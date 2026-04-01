"""Tests for deploy_guardian agent and tools."""
import json
import sys
import os
import pytest
from unittest.mock import MagicMock, patch

_GUARDIAN_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), '..', 'deploy_guardian')
)


@pytest.fixture(autouse=True)
def _set_path(tmp_path):
    sys.path.insert(0, _GUARDIAN_DIR)
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    os.environ['PROJECT_ID'] = 'test-project'
    os.environ['DEPLOYMENT_TIER'] = 'testing'
    os.environ['GUARDIAN_MODEL'] = 'us.anthropic.claude-opus-4-5-20251101-v1:0'
    os.environ['AWS_DEFAULT_REGION'] = 'us-east-1'
    yield
    if _GUARDIAN_DIR in sys.path:
        sys.path.remove(_GUARDIAN_DIR)
    for key in ('CODEBUILD_SRC_DIR', 'PROJECT_ID', 'DEPLOYMENT_TIER',
                'GUARDIAN_MODEL', 'AWS_DEFAULT_REGION'):
        os.environ.pop(key, None)
    # Clean up loaded modules
    for mod in ('tools', 'deploy_guardian'):
        sys.modules.pop(mod, None)


# ---------------------------------------------------------------------------
# tools.py tests
# ---------------------------------------------------------------------------


class TestRunCmd:
    """Tests for the internal _run_cmd helper."""

    def test_run_cmd_success(self, tmp_path):
        sys.modules.pop('tools', None)
        from tools import _run_cmd
        result = _run_cmd('echo hello')
        assert 'Exit code: 0' in result
        assert 'hello' in result

    def test_run_cmd_failure(self, tmp_path):
        sys.modules.pop('tools', None)
        from tools import _run_cmd
        result = _run_cmd('exit 42')
        assert 'Exit code: 42' in result

    def test_run_cmd_stderr(self, tmp_path):
        sys.modules.pop('tools', None)
        from tools import _run_cmd
        result = _run_cmd('echo errormsg >&2')
        assert 'errormsg' in result

    def test_run_cmd_timeout(self, tmp_path):
        sys.modules.pop('tools', None)
        import subprocess
        from tools import _run_cmd
        with patch('tools.subprocess.run', side_effect=subprocess.TimeoutExpired('cmd', 1)):
            with pytest.raises(subprocess.TimeoutExpired):
                _run_cmd('sleep 999', timeout=1)


class TestReadCdkDiff:
    """Tests for the read_cdk_diff tool."""

    def test_read_cdk_diff_calls_subprocess(self, tmp_path):
        sys.modules.pop('tools', None)
        with patch('tools._run_cmd', return_value='Exit code: 0\nStack PSP-Database\n  + AWS::DynamoDB::Table') as mock_run:
            from tools import read_cdk_diff
            result = read_cdk_diff('testing')
            assert 'DynamoDB' in result
            mock_run.assert_called_once()
            # Verify the command includes the deployment tier
            cmd_arg = mock_run.call_args[0][0]
            assert 'deploymentTier=testing' in cmd_arg

    def test_read_cdk_diff_premium_tier(self, tmp_path):
        sys.modules.pop('tools', None)
        with patch('tools._run_cmd', return_value='Exit code: 0\nNo changes') as mock_run:
            from tools import read_cdk_diff
            result = read_cdk_diff('premium')
            cmd_arg = mock_run.call_args[0][0]
            assert 'deploymentTier=premium' in cmd_arg


class TestReadSourceFile:
    """Tests for the read_source_file tool."""

    def test_read_source_file_success(self, tmp_path):
        (tmp_path / 'main.py').write_text('print("hello")')
        os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
        sys.modules.pop('tools', None)
        from tools import read_source_file
        content = read_source_file('main.py')
        assert 'hello' in content

    def test_read_source_file_nested(self, tmp_path):
        nested = tmp_path / 'src' / 'app'
        nested.mkdir(parents=True)
        (nested / 'config.py').write_text('DB_HOST = "localhost"')
        os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
        sys.modules.pop('tools', None)
        from tools import read_source_file
        content = read_source_file('src/app/config.py')
        assert 'DB_HOST' in content

    def test_read_source_file_outside_repo(self, tmp_path):
        os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
        sys.modules.pop('tools', None)
        from tools import read_source_file
        with pytest.raises(ValueError, match='outside the repo root'):
            read_source_file('../../etc/passwd')

    def test_read_source_file_not_found(self, tmp_path):
        os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
        sys.modules.pop('tools', None)
        from tools import read_source_file
        with pytest.raises(FileNotFoundError):
            read_source_file('nonexistent.py')


class TestReadCloudformationTemplate:
    """Tests for the read_cloudformation_template tool."""

    def test_read_template_exact_match(self, tmp_path):
        cdk_out = tmp_path / 'apps' / 'infra' / 'cdk.out'
        cdk_out.mkdir(parents=True)
        template = {'Resources': {'Table': {'Type': 'AWS::DynamoDB::Table'}}}
        (cdk_out / 'PSP-Database.template.json').write_text(json.dumps(template))
        os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
        sys.modules.pop('tools', None)
        from tools import read_cloudformation_template
        result = read_cloudformation_template('PSP-Database')
        parsed = json.loads(result)
        assert 'Resources' in parsed
        assert parsed['Resources']['Table']['Type'] == 'AWS::DynamoDB::Table'

    def test_read_template_glob_match(self, tmp_path):
        cdk_out = tmp_path / 'apps' / 'infra' / 'cdk.out'
        cdk_out.mkdir(parents=True)
        template = {'Resources': {'Func': {'Type': 'AWS::Lambda::Function'}}}
        (cdk_out / 'MyApp-PSP-Functions-ABC123.template.json').write_text(
            json.dumps(template)
        )
        os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
        sys.modules.pop('tools', None)
        from tools import read_cloudformation_template
        result = read_cloudformation_template('PSP-Functions')
        parsed = json.loads(result)
        assert 'Func' in parsed['Resources']

    def test_read_template_not_found(self, tmp_path):
        cdk_out = tmp_path / 'apps' / 'infra' / 'cdk.out'
        cdk_out.mkdir(parents=True)
        (cdk_out / 'OtherStack.template.json').write_text('{}')
        os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
        sys.modules.pop('tools', None)
        from tools import read_cloudformation_template
        result = read_cloudformation_template('PSP-Missing')
        assert 'Template not found' in result
        assert 'OtherStack.template.json' in result

    def test_read_template_empty_cdk_out(self, tmp_path):
        cdk_out = tmp_path / 'apps' / 'infra' / 'cdk.out'
        cdk_out.mkdir(parents=True)
        os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
        sys.modules.pop('tools', None)
        from tools import read_cloudformation_template
        result = read_cloudformation_template('PSP-Database')
        assert 'Template not found' in result


class TestListStackResources:
    """Tests for the list_stack_resources tool."""

    def test_list_resources_success(self, tmp_path):
        sys.modules.pop('tools', None)
        mock_cfn = MagicMock()
        mock_paginator = MagicMock()
        mock_paginator.paginate.return_value = [
            {
                'StackResourceSummaries': [
                    {
                        'LogicalResourceId': 'ProjectsTable',
                        'ResourceType': 'AWS::DynamoDB::Table',
                        'ResourceStatus': 'CREATE_COMPLETE',
                        'PhysicalResourceId': 'PSP-Projects',
                    },
                    {
                        'LogicalResourceId': 'LambdaFunction',
                        'ResourceType': 'AWS::Lambda::Function',
                        'ResourceStatus': 'UPDATE_COMPLETE',
                    },
                ]
            }
        ]
        mock_cfn.get_paginator.return_value = mock_paginator

        with patch('boto3.client', return_value=mock_cfn):
            from tools import list_stack_resources
            result = list_stack_resources('PSP-Database')

        parsed = json.loads(result)
        assert len(parsed) == 2
        assert parsed[0]['logicalId'] == 'ProjectsTable'
        assert parsed[0]['type'] == 'AWS::DynamoDB::Table'
        assert parsed[1]['physicalId'] == 'N/A'

    def test_list_resources_error(self, tmp_path):
        sys.modules.pop('tools', None)
        mock_cfn = MagicMock()
        mock_cfn.get_paginator.side_effect = Exception('Stack not found')

        with patch('boto3.client', return_value=mock_cfn):
            from tools import list_stack_resources
            result = list_stack_resources('NonExistent')

        assert 'Error listing resources' in result
        assert 'Stack not found' in result

    def test_list_resources_multiple_pages(self, tmp_path):
        sys.modules.pop('tools', None)
        mock_cfn = MagicMock()
        mock_paginator = MagicMock()
        mock_paginator.paginate.return_value = [
            {
                'StackResourceSummaries': [
                    {
                        'LogicalResourceId': 'Resource1',
                        'ResourceType': 'AWS::S3::Bucket',
                        'ResourceStatus': 'CREATE_COMPLETE',
                        'PhysicalResourceId': 'bucket-1',
                    },
                ]
            },
            {
                'StackResourceSummaries': [
                    {
                        'LogicalResourceId': 'Resource2',
                        'ResourceType': 'AWS::Lambda::Function',
                        'ResourceStatus': 'CREATE_COMPLETE',
                        'PhysicalResourceId': 'func-1',
                    },
                ]
            },
        ]
        mock_cfn.get_paginator.return_value = mock_paginator

        with patch('boto3.client', return_value=mock_cfn):
            from tools import list_stack_resources
            result = list_stack_resources('PSP-Stack')

        parsed = json.loads(result)
        assert len(parsed) == 2
        assert parsed[0]['logicalId'] == 'Resource1'
        assert parsed[1]['logicalId'] == 'Resource2'


class TestGetCurrentStackTemplate:
    """Tests for the get_current_stack_template tool."""

    def test_get_template_dict_body(self, tmp_path):
        sys.modules.pop('tools', None)
        mock_cfn = MagicMock()
        template_dict = {'Resources': {'Table': {'Type': 'AWS::DynamoDB::Table'}}}
        mock_cfn.get_template.return_value = {'TemplateBody': template_dict}

        with patch('boto3.client', return_value=mock_cfn):
            from tools import get_current_stack_template
            result = get_current_stack_template('PSP-Database')

        parsed = json.loads(result)
        assert parsed['Resources']['Table']['Type'] == 'AWS::DynamoDB::Table'
        mock_cfn.get_template.assert_called_once_with(
            StackName='PSP-Database', TemplateStage='Processed'
        )

    def test_get_template_string_body(self, tmp_path):
        sys.modules.pop('tools', None)
        mock_cfn = MagicMock()
        template_str = '{"Resources": {}}'
        mock_cfn.get_template.return_value = {'TemplateBody': template_str}

        with patch('boto3.client', return_value=mock_cfn):
            from tools import get_current_stack_template
            result = get_current_stack_template('PSP-Database')

        assert result == '{"Resources": {}}'

    def test_get_template_error(self, tmp_path):
        sys.modules.pop('tools', None)
        mock_cfn = MagicMock()
        mock_cfn.get_template.side_effect = Exception('Access denied')

        with patch('boto3.client', return_value=mock_cfn):
            from tools import get_current_stack_template
            result = get_current_stack_template('PSP-Database')

        assert 'Error fetching template' in result
        assert 'Access denied' in result


# ---------------------------------------------------------------------------
# deploy_guardian.py tests
# ---------------------------------------------------------------------------


class TestParseVerdict:
    """Tests for _parse_verdict."""

    def test_parse_approve_verdict(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        from deploy_guardian import _parse_verdict

        text = (
            'I analyzed the diff and everything looks safe.\n'
            'GUARDIAN_VERDICT: {"verdict": "APPROVE", "summary": "No dangerous changes", "details": []}\n'
            'Done.'
        )
        verdict = _parse_verdict(text)
        assert verdict['verdict'] == 'APPROVE'
        assert verdict['summary'] == 'No dangerous changes'
        assert verdict['details'] == []

    def test_parse_reject_verdict(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        from deploy_guardian import _parse_verdict

        text = (
            'This is dangerous.\n'
            'GUARDIAN_VERDICT: {"verdict": "REJECT", "summary": "Data loss risk", '
            '"details": ["DynamoDB table replacement", "S3 bucket deletion"]}\n'
        )
        verdict = _parse_verdict(text)
        assert verdict['verdict'] == 'REJECT'
        assert verdict['summary'] == 'Data loss risk'
        assert len(verdict['details']) == 2
        assert 'DynamoDB table replacement' in verdict['details']

    def test_parse_verdict_no_structured_output(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        from deploy_guardian import _parse_verdict

        text = 'The agent rambled on without producing a verdict.'
        verdict = _parse_verdict(text)
        assert verdict['verdict'] == 'REJECT'
        assert 'defaulting to REJECT' in verdict['summary']
        assert len(verdict['details']) == 1

    def test_parse_verdict_malformed_json(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        from deploy_guardian import _parse_verdict

        text = 'GUARDIAN_VERDICT: {not valid json}'
        verdict = _parse_verdict(text)
        assert verdict['verdict'] == 'REJECT'
        assert 'defaulting to REJECT' in verdict['summary']

    def test_parse_verdict_multiple_lines_picks_first(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        from deploy_guardian import _parse_verdict

        text = (
            'GUARDIAN_VERDICT: {"verdict": "APPROVE", "summary": "safe", "details": []}\n'
            'GUARDIAN_VERDICT: {"verdict": "REJECT", "summary": "oops", "details": ["x"]}\n'
        )
        verdict = _parse_verdict(text)
        assert verdict['verdict'] == 'APPROVE'

    def test_parse_verdict_with_extra_whitespace(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        from deploy_guardian import _parse_verdict

        text = '  GUARDIAN_VERDICT:   {"verdict": "APPROVE", "summary": "ok", "details": []}  '
        verdict = _parse_verdict(text)
        assert verdict['verdict'] == 'APPROVE'

    def test_parse_verdict_empty_string(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        from deploy_guardian import _parse_verdict

        verdict = _parse_verdict('')
        assert verdict['verdict'] == 'REJECT'


class TestWriteVerdictToSsm:
    """Tests for _write_verdict_to_ssm."""

    def test_write_verdict_success(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        mock_ssm = MagicMock()

        with patch('boto3.client', return_value=mock_ssm):
            from deploy_guardian import _write_verdict_to_ssm
            verdict = {'verdict': 'APPROVE', 'summary': 'safe', 'details': []}
            _write_verdict_to_ssm('my-project', verdict)

        mock_ssm.put_parameter.assert_called_once_with(
            Name='/psp/guardian/my-project/verdict',
            Value=json.dumps(verdict),
            Type='String',
            Overwrite=True,
        )

    def test_write_verdict_reject(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        mock_ssm = MagicMock()

        with patch('boto3.client', return_value=mock_ssm):
            from deploy_guardian import _write_verdict_to_ssm
            verdict = {
                'verdict': 'REJECT',
                'summary': 'danger',
                'details': ['data loss'],
            }
            _write_verdict_to_ssm('risky-project', verdict)

        call_args = mock_ssm.put_parameter.call_args
        assert call_args[1]['Name'] == '/psp/guardian/risky-project/verdict'
        written = json.loads(call_args[1]['Value'])
        assert written['verdict'] == 'REJECT'

    def test_write_verdict_ssm_error(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        mock_ssm = MagicMock()
        mock_ssm.put_parameter.side_effect = Exception('SSM throttled')

        with patch('boto3.client', return_value=mock_ssm):
            from deploy_guardian import _write_verdict_to_ssm
            with pytest.raises(Exception, match='SSM throttled'):
                _write_verdict_to_ssm('project', {'verdict': 'APPROVE'})

    def test_write_verdict_uses_region_env(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        os.environ['AWS_DEFAULT_REGION'] = 'eu-west-1'
        mock_ssm = MagicMock()

        with patch('boto3.client', return_value=mock_ssm) as mock_client_ctor:
            from deploy_guardian import _write_verdict_to_ssm
            _write_verdict_to_ssm('proj', {'verdict': 'APPROVE'})
            mock_client_ctor.assert_called_with('ssm', region_name='eu-west-1')


class TestRunDeployGuardian:
    """Tests for the main run_deploy_guardian entry point."""

    def test_run_approve_flow(self, tmp_path):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)

        approve_text = (
            'Analysis complete.\n'
            'GUARDIAN_VERDICT: {"verdict": "APPROVE", "summary": "All safe", "details": []}'
        )
        mock_agent_instance = MagicMock()
        mock_agent_instance.return_value = approve_text
        mock_agent_cls = MagicMock(return_value=mock_agent_instance)

        mock_ssm = MagicMock()

        with patch('deploy_guardian.Agent', mock_agent_cls), \
             patch('deploy_guardian.BedrockModel') as mock_model_cls, \
             patch('boto3.client', return_value=mock_ssm):
            from deploy_guardian import run_deploy_guardian
            run_deploy_guardian()

        # Verify SSM was called with APPROVE verdict
        ssm_call = mock_ssm.put_parameter.call_args
        written = json.loads(ssm_call[1]['Value'])
        assert written['verdict'] == 'APPROVE'
        assert written['projectId'] == 'test-project'

        # Verify model was created with correct params
        mock_model_cls.assert_called_once_with(
            model_id='us.anthropic.claude-opus-4-5-20251101-v1:0',
            max_tokens=8192,
            temperature=0.1,
        )

    def test_run_reject_flow(self, tmp_path):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)

        reject_text = (
            'GUARDIAN_VERDICT: {"verdict": "REJECT", "summary": "DynamoDB replaced", '
            '"details": ["Table PSP-Projects will be replaced"]}'
        )
        mock_agent_instance = MagicMock()
        mock_agent_instance.return_value = reject_text
        mock_agent_cls = MagicMock(return_value=mock_agent_instance)

        mock_ssm = MagicMock()

        with patch('deploy_guardian.Agent', mock_agent_cls), \
             patch('deploy_guardian.BedrockModel'), \
             patch('boto3.client', return_value=mock_ssm):
            from deploy_guardian import run_deploy_guardian
            run_deploy_guardian()

        ssm_call = mock_ssm.put_parameter.call_args
        written = json.loads(ssm_call[1]['Value'])
        assert written['verdict'] == 'REJECT'
        assert 'DynamoDB replaced' in written['summary']

    def test_run_unstructured_output_defaults_reject(self, tmp_path):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)

        mock_agent_instance = MagicMock()
        mock_agent_instance.return_value = 'I could not analyze the diff properly.'
        mock_agent_cls = MagicMock(return_value=mock_agent_instance)

        mock_ssm = MagicMock()

        with patch('deploy_guardian.Agent', mock_agent_cls), \
             patch('deploy_guardian.BedrockModel'), \
             patch('boto3.client', return_value=mock_ssm):
            from deploy_guardian import run_deploy_guardian
            run_deploy_guardian()

        ssm_call = mock_ssm.put_parameter.call_args
        written = json.loads(ssm_call[1]['Value'])
        assert written['verdict'] == 'REJECT'
        assert 'defaulting to REJECT' in written['summary']

    def test_run_missing_project_id(self, tmp_path):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        os.environ.pop('PROJECT_ID', None)

        with patch('deploy_guardian.Agent', MagicMock()), \
             patch('deploy_guardian.BedrockModel'):
            from deploy_guardian import run_deploy_guardian
            with pytest.raises(KeyError):
                run_deploy_guardian()

    def test_run_default_tier_and_model(self, tmp_path):
        """Verify defaults when DEPLOYMENT_TIER and GUARDIAN_MODEL are not set."""
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        os.environ.pop('DEPLOYMENT_TIER', None)
        os.environ.pop('GUARDIAN_MODEL', None)

        approve_text = 'GUARDIAN_VERDICT: {"verdict": "APPROVE", "summary": "ok", "details": []}'
        mock_agent_instance = MagicMock()
        mock_agent_instance.return_value = approve_text
        mock_agent_cls = MagicMock(return_value=mock_agent_instance)
        mock_ssm = MagicMock()

        with patch('deploy_guardian.Agent', mock_agent_cls), \
             patch('deploy_guardian.BedrockModel') as mock_model, \
             patch('boto3.client', return_value=mock_ssm):
            from deploy_guardian import run_deploy_guardian
            run_deploy_guardian()

        # Verify default model is used
        mock_model.assert_called_once_with(
            model_id='us.anthropic.claude-opus-4-5-20251101-v1:0',
            max_tokens=8192,
            temperature=0.1,
        )

    def test_run_agent_receives_correct_prompt(self, tmp_path):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)

        approve_text = 'GUARDIAN_VERDICT: {"verdict": "APPROVE", "summary": "ok", "details": []}'
        mock_agent_instance = MagicMock()
        mock_agent_instance.return_value = approve_text
        mock_agent_cls = MagicMock(return_value=mock_agent_instance)
        mock_ssm = MagicMock()

        with patch('deploy_guardian.Agent', mock_agent_cls), \
             patch('deploy_guardian.BedrockModel'), \
             patch('boto3.client', return_value=mock_ssm):
            from deploy_guardian import run_deploy_guardian
            run_deploy_guardian()

        # Verify the agent was called with a prompt containing project_id and tier
        prompt = mock_agent_instance.call_args[0][0]
        assert 'test-project' in prompt
        assert 'testing' in prompt
        assert 'read_cdk_diff' in prompt

    def test_run_agent_created_with_tools(self, tmp_path):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)

        approve_text = 'GUARDIAN_VERDICT: {"verdict": "APPROVE", "summary": "ok", "details": []}'
        mock_agent_instance = MagicMock()
        mock_agent_instance.return_value = approve_text
        mock_agent_cls = MagicMock(return_value=mock_agent_instance)
        mock_ssm = MagicMock()

        with patch('deploy_guardian.Agent', mock_agent_cls), \
             patch('deploy_guardian.BedrockModel'), \
             patch('boto3.client', return_value=mock_ssm):
            from deploy_guardian import run_deploy_guardian
            run_deploy_guardian()

        # Agent should have been instantiated with 5 tools and system_prompt
        agent_kwargs = mock_agent_cls.call_args[1]
        assert 'tools' in agent_kwargs
        assert len(agent_kwargs['tools']) == 5
        assert 'system_prompt' in agent_kwargs
        assert 'Deploy Guardian' in agent_kwargs['system_prompt']

    def test_run_verdict_includes_project_id(self, tmp_path):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)

        approve_text = 'GUARDIAN_VERDICT: {"verdict": "APPROVE", "summary": "ok", "details": []}'
        mock_agent_instance = MagicMock()
        mock_agent_instance.return_value = approve_text
        mock_agent_cls = MagicMock(return_value=mock_agent_instance)
        mock_ssm = MagicMock()

        with patch('deploy_guardian.Agent', mock_agent_cls), \
             patch('deploy_guardian.BedrockModel'), \
             patch('boto3.client', return_value=mock_ssm):
            from deploy_guardian import run_deploy_guardian
            run_deploy_guardian()

        ssm_call = mock_ssm.put_parameter.call_args
        written = json.loads(ssm_call[1]['Value'])
        assert written['projectId'] == 'test-project'


class TestSystemPrompt:
    """Tests for the SYSTEM_PROMPT constant."""

    def test_system_prompt_contains_rubric(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        from deploy_guardian import SYSTEM_PROMPT
        assert 'DATA LOSS' in SYSTEM_PROMPT
        assert 'SECURITY' in SYSTEM_PROMPT
        assert 'COST' in SYSTEM_PROMPT
        assert 'AVAILABILITY' in SYSTEM_PROMPT
        assert 'BLAST RADIUS' in SYSTEM_PROMPT
        assert 'GUARDIAN_VERDICT' in SYSTEM_PROMPT

    def test_system_prompt_verdict_format(self):
        sys.modules.pop('deploy_guardian', None)
        sys.modules.pop('tools', None)
        from deploy_guardian import SYSTEM_PROMPT
        assert '"verdict": "APPROVE"' in SYSTEM_PROMPT
        assert '"verdict": "REJECT"' in SYSTEM_PROMPT
