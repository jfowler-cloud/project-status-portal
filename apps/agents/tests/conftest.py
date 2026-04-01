"""Shared pytest fixtures for agent tests."""
import os
import sys
from unittest.mock import MagicMock, patch

os.environ['POWERTOOLS_TRACE_DISABLED'] = 'true'
os.environ['POWERTOOLS_METRICS_DISABLED'] = 'true'
os.environ['POWERTOOLS_SERVICE_NAME'] = 'test'

if 'aws_xray_sdk' not in sys.modules:
    _xray_stub = MagicMock()
    sys.modules['aws_xray_sdk'] = _xray_stub
    sys.modules['aws_xray_sdk.core'] = _xray_stub
    sys.modules['aws_xray_sdk.core.xray_recorder'] = _xray_stub

_pt = MagicMock()
_pt.Logger.return_value = MagicMock()
_pt.Tracer.return_value = MagicMock()
_pt.Tracer.return_value.capture_lambda_handler = lambda fn: fn
_pt.Metrics.return_value = MagicMock()
_pt.Metrics.return_value.log_metrics = lambda fn: fn
_pt.metrics = MagicMock()
_pt.metrics.MetricUnit = MagicMock()
sys.modules['aws_lambda_powertools'] = _pt
sys.modules['aws_lambda_powertools.logging'] = _pt
sys.modules['aws_lambda_powertools.tracing'] = _pt
sys.modules['aws_lambda_powertools.utilities'] = _pt
sys.modules['aws_lambda_powertools.utilities.typing'] = _pt
sys.modules['aws_lambda_powertools.metrics'] = _pt.metrics

# Stub strands — @tool must be a no-op passthrough
_strands = MagicMock()
_strands.Agent = MagicMock(return_value=MagicMock())
_strands.tool = lambda fn: fn
sys.modules['strands'] = _strands
sys.modules['strands.models'] = MagicMock()
sys.modules['strands.models.bedrock'] = MagicMock()

_base = os.path.dirname(__file__)
_shared = os.path.abspath(os.path.join(_base, '..', 'shared'))
sys.path.insert(0, _shared)

# Table env vars
os.environ.setdefault('PSP_PROJECTS_TABLE', 'PSP-Projects')
os.environ.setdefault('PSP_TEST_RUNS_TABLE', 'PSP-TestRuns')
os.environ.setdefault('PSP_PROJECT_RUNS_TABLE', 'PSP-ProjectRuns')
os.environ.setdefault('PSP_FINDINGS_TABLE', 'PSP-Findings')
os.environ.setdefault('PSP_COMPLEX_FIX_RUNS_TABLE', 'PSP-ComplexFixRuns')
os.environ.setdefault('ARTIFACTS_BUCKET', 'psp-artifacts')
os.environ.setdefault('WORKFLOW_ARN', 'arn:aws:states:us-east-1:123456789:stateMachine:PSP-Workflow')
os.environ.setdefault('DEPLOYMENT_TIER', 'testing')
os.environ.setdefault('AWS_REGION', 'us-east-1')
os.environ.setdefault('FIX_AGENT_MODEL', 'us.anthropic.claude-haiku-4-5-20251001-v1:0')
os.environ.setdefault('COMPLEX_FIX_AGENT_MODEL', 'us.anthropic.claude-opus-4-5-20251101-v1:0')
os.environ.setdefault('GITHUB_TOKEN_SECRET_NAME', 'psp/github-pat')
os.environ.setdefault('SLACK_WEBHOOK_PARAMETER_NAME', 'psp/slack-webhook-url')
os.environ.setdefault('TEST_RUNNER_PROJECT', 'PSP-TestRunner')
os.environ.setdefault('FIX_AGENT_PROJECT', 'PSP-FixAgent')
os.environ.setdefault('COMPLEX_FIX_AGENT_PROJECT', 'PSP-ComplexFixAgent')

import pytest

_mock_boto3_client = MagicMock()
_mock_boto3_resource = MagicMock()
patch('boto3.client', return_value=_mock_boto3_client).start()
patch('boto3.resource', return_value=_mock_boto3_resource).start()

_base = os.path.dirname(__file__)
_AGENT_DIRS = [
    os.path.abspath(os.path.join(_base, '..', d))
    for d in ('deprecation_checker', 'fix_agent', 'complex_fix_agent', 'deploy_guardian')
]
_HANDLER_MODULES = ('handler', 'tools', 'agent', 'config', 'db', 'checker',
                    'fix_agent', 'complex_fix_agent', 'deploy_guardian', 'github_client')


@pytest.fixture(autouse=True)
def _isolate_handler_module():
    """Evict handler/tools/agent from sys.modules before every test."""
    for mod in _HANDLER_MODULES:
        sys.modules.pop(mod, None)
    for d in _AGENT_DIRS:
        while d in sys.path:
            sys.path.remove(d)
    yield
    for mod in _HANDLER_MODULES:
        sys.modules.pop(mod, None)
