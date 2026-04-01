"""Tests for fix_agent tools and entry point."""
import sys
import os
import pytest
from unittest.mock import MagicMock, patch

_FIX_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'fix_agent'))


@pytest.fixture(autouse=True)
def _set_path(tmp_path):
    sys.path.insert(0, _FIX_DIR)
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    yield
    if _FIX_DIR in sys.path:
        sys.path.remove(_FIX_DIR)
    os.environ.pop('CODEBUILD_SRC_DIR', None)


def test_read_source_file(tmp_path):
    (tmp_path / 'main.py').write_text('print("hello")')
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    # Reload tools to pick up new CODEBUILD_SRC_DIR
    sys.modules.pop('tools', None)
    from tools import read_source_file
    content = read_source_file('main.py')
    assert 'hello' in content


def test_read_source_file_outside_repo(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import read_source_file
    with pytest.raises(ValueError, match='outside the repo root'):
        read_source_file('../../etc/passwd')


def test_read_source_file_denylist(tmp_path):
    (tmp_path / '.env').write_text('SECRET=abc')
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import read_source_file
    with pytest.raises(ValueError, match='denylist'):
        read_source_file('.env')


def test_write_fix(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    import tools
    tools._write_count = 0
    result = tools.write_fix('output.py', 'x = 1')
    assert '1/3' in result
    assert (tmp_path / 'output.py').read_text() == 'x = 1'


def test_write_fix_limit_enforced(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    import tools
    tools._write_count = 3
    with pytest.raises(RuntimeError, match='Write limit'):
        tools.write_fix('file.py', 'content')


def test_run_verification_test(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import run_verification_test
    result = run_verification_test('echo hello_test')
    assert 'hello_test' in result
    assert 'Exit code: 0' in result


def test_run_verification_test_failure(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import run_verification_test
    result = run_verification_test('exit 1')
    assert 'Exit code: 1' in result


def test_create_github_pr(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    with patch('github_client.create_pull_request', return_value='https://github.com/owner/repo/pull/1') as mock_pr:
        sys.modules['github_client'] = MagicMock()
        sys.modules['github_client'].create_pull_request = mock_pr
        from tools import create_github_pr
        url = create_github_pr('owner/repo', 'fix/branch', 'Fix: test', 'body')
    assert 'github.com' in url


def test_fix_agent_project_not_found(tmp_path):
    os.environ['PROJECT_ID'] = 'nonexistent'
    os.environ['RUN_ID'] = 'r1'
    os.environ['FINDING_ID'] = 'f1'
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    with patch('fix_agent.get_project', return_value=None):
        from fix_agent import run_fix_agent
        with pytest.raises(RuntimeError, match='not found'):
            run_fix_agent()
    """Test the main fix_agent entry point."""
    os.environ['PROJECT_ID'] = 'p1'
    os.environ['RUN_ID'] = 'r1'
    os.environ['FINDING_ID'] = 'f1'
    os.environ['FIX_RUN_ID'] = 'fix-run-1'
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)

    mock_table = MagicMock()
    mock_table.get_item.return_value = {
        'Item': {'projectId': 'p1', 'githubRepo': 'owner/repo', 'branch': 'main'}
    }
    mock_findings_table = MagicMock()
    mock_findings_table.get_item.return_value = {
        'Item': {'findingId': 'f1', 'title': 'Test failure', 'description': 'desc', 'severity': 'HIGH'}
    }

    mock_agent_instance = MagicMock()
    mock_agent_instance.return_value = 'Fix applied'

    with patch('fix_agent.get_project', return_value={'projectId': 'p1', 'githubRepo': 'owner/repo', 'branch': 'main'}), \
         patch('fix_agent.put_item') as mock_put, \
         patch('fix_agent.update_item') as mock_update, \
         patch('fix_agent.boto3') as mock_boto3, \
         patch('fix_agent.Agent', return_value=mock_agent_instance):
        mock_boto3.resource.return_value.Table.return_value = mock_findings_table
        from fix_agent import run_fix_agent
        run_fix_agent()

    mock_put.assert_called()
    mock_update.assert_called()
