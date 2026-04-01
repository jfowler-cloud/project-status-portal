"""Tests for complex_fix_agent tools and entry point."""
import sys
import os
import pytest
from unittest.mock import MagicMock, patch

_COMPLEX_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'complex_fix_agent'))


@pytest.fixture(autouse=True)
def _set_path(tmp_path):
    sys.path.insert(0, _COMPLEX_DIR)
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    yield
    if _COMPLEX_DIR in sys.path:
        sys.path.remove(_COMPLEX_DIR)
    os.environ.pop('CODEBUILD_SRC_DIR', None)


def test_read_source_file(tmp_path):
    (tmp_path / 'app.py').write_text('x = 42')
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import read_source_file
    assert 'x = 42' in read_source_file('app.py')


def test_write_fix_no_limit(tmp_path):
    """Complex agent has no write limit."""
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import write_fix
    for i in range(5):
        result = write_fix(f'file{i}.py', f'x = {i}')
        assert 'Written' in result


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


def test_create_github_pr_complex(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    mock_gh = MagicMock()
    mock_gh.create_pull_request = MagicMock(return_value='https://github.com/owner/repo/pull/2')
    sys.modules['github_client'] = mock_gh
    from tools import create_github_pr
    url = create_github_pr('owner/repo', 'complex-fix/branch', 'Complex fix', 'body')
    assert 'github.com' in url


def test_write_test(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import write_test
    result = write_test('tests/test_new.py', 'def test_x(): pass')
    assert 'Written test' in result
    assert (tmp_path / 'tests' / 'test_new.py').exists()


def test_run_full_test_suite_unknown(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import run_full_test_suite
    result = run_full_test_suite('unknown')
    assert 'Unknown suite' in result


def test_run_full_test_suite_backend(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import run_full_test_suite
    result = run_full_test_suite('backend')
    # Will fail (uv not installed in test env) but should return output
    assert 'Exit code:' in result


def test_run_health_check(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import run_health_check
    result = run_health_check('echo health_ok')
    assert 'health_ok' in result


def test_get_coverage_diff(tmp_path):
    import json
    before = {'totals': {'percent_covered': 80.0}}
    after = {'totals': {'percent_covered': 85.5}}
    (tmp_path / 'before.json').write_text(json.dumps(before))
    (tmp_path / 'after.json').write_text(json.dumps(after))
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import get_coverage_diff
    result = get_coverage_diff('before.json', 'after.json')
    assert '80.0%' in result
    assert '85.5%' in result
    assert '+5.5%' in result


def test_get_coverage_diff_bad_file(tmp_path):
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    sys.modules.pop('tools', None)
    from tools import get_coverage_diff
    result = get_coverage_diff('nonexistent.json', 'also_nonexistent.json')
    assert 'Could not compute' in result


def test_complex_fix_agent_project_not_found(tmp_path):
    os.environ['PROJECT_ID'] = 'nonexistent'
    os.environ['RUN_ID'] = 'r1'
    os.environ['FINDING_ID'] = 'f1'
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)
    with patch('complex_fix_agent.get_project', return_value=None):
        from complex_fix_agent import run_complex_fix_agent
        with pytest.raises(RuntimeError, match='not found'):
            run_complex_fix_agent()
    os.environ['PROJECT_ID'] = 'p1'
    os.environ['RUN_ID'] = 'r1'
    os.environ['FINDING_ID'] = 'f1'
    os.environ['FIX_RUN_ID'] = 'fix-run-2'
    os.environ['CODEBUILD_SRC_DIR'] = str(tmp_path)

    mock_findings_table = MagicMock()
    mock_findings_table.get_item.return_value = {
        'Item': {'findingId': 'f1', 'title': 'Complex issue', 'description': 'desc', 'severity': 'CRITICAL'}
    }
    mock_agent_instance = MagicMock()
    mock_agent_instance.return_value = 'Complex fix applied'

    with patch('complex_fix_agent.get_project', return_value={'projectId': 'p1', 'githubRepo': 'owner/repo', 'branch': 'main'}), \
         patch('complex_fix_agent.put_item') as mock_put, \
         patch('complex_fix_agent.update_item') as mock_update, \
         patch('complex_fix_agent.boto3') as mock_boto3, \
         patch('complex_fix_agent.Agent', return_value=mock_agent_instance):
        mock_boto3.resource.return_value.Table.return_value = mock_findings_table
        from complex_fix_agent import run_complex_fix_agent
        run_complex_fix_agent()

    mock_put.assert_called()
    mock_update.assert_called()
