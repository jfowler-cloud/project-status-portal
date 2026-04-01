"""Tests for shared config and db helpers."""
import sys
import os
import pytest
from unittest.mock import MagicMock, patch

_SHARED_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'shared'))


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _SHARED_DIR)
    yield
    if _SHARED_DIR in sys.path:
        sys.path.remove(_SHARED_DIR)


# ── config ────────────────────────────────────────────────────────────────────

def test_config_defaults():
    from config import AppConfig
    cfg = AppConfig(
        psp_projects_table='P',
        psp_test_runs_table='T',
        psp_project_runs_table='PR',
        psp_findings_table='F',
        psp_complex_fix_runs_table='CF',
    )
    assert cfg.deployment_tier == 'testing'
    assert cfg.aws_region == 'us-east-1'
    assert cfg.bedrock_max_tokens == 8192
    assert cfg.max_consecutive_setup_failures == 3


def test_config_missing_table_raises():
    import os
    from pydantic import ValidationError
    from config import AppConfig
    # Temporarily remove required table env vars
    keys = ['PSP_PROJECTS_TABLE', 'PSP_TEST_RUNS_TABLE', 'PSP_PROJECT_RUNS_TABLE',
            'PSP_FINDINGS_TABLE', 'PSP_COMPLEX_FIX_RUNS_TABLE']
    saved = {k: os.environ.pop(k) for k in keys if k in os.environ}
    try:
        with pytest.raises(ValidationError):
            AppConfig()
    finally:
        os.environ.update(saved)


# ── db ────────────────────────────────────────────────────────────────────────

def test_get_table():
    from db import get_table
    table = get_table('PSP-Projects')
    assert table is not None


def test_get_project_found():
    mock_table = MagicMock()
    mock_table.get_item.return_value = {'Item': {'projectId': 'idea-fairy', 'name': 'Idea Fairy'}}
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import get_project
        result = get_project('idea-fairy')
    assert result['projectId'] == 'idea-fairy'


def test_get_project_not_found():
    mock_table = MagicMock()
    mock_table.get_item.return_value = {}
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import get_project
        result = get_project('nonexistent')
    assert result is None


def test_get_test_run():
    mock_table = MagicMock()
    mock_table.get_item.return_value = {'Item': {'runId': 'run-1'}}
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import get_test_run
        result = get_test_run('run-1')
    assert result['runId'] == 'run-1'


def test_get_project_run():
    mock_table = MagicMock()
    mock_table.get_item.return_value = {'Item': {'runId': 'run-1', 'projectId': 'p1'}}
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import get_project_run
        result = get_project_run('run-1', 'p1')
    assert result['runId'] == 'run-1'


def test_list_projects():
    mock_table = MagicMock()
    mock_table.scan.return_value = {'Items': [{'projectId': 'p1'}, {'projectId': 'p2'}]}
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import list_projects
        result = list_projects()
    assert len(result) == 2


def test_list_project_runs():
    mock_table = MagicMock()
    mock_table.query.return_value = {'Items': [{'runId': 'r1', 'projectId': 'p1'}]}
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import list_project_runs
        result = list_project_runs('r1')
    assert len(result) == 1


def test_list_findings_by_run():
    mock_table = MagicMock()
    mock_table.query.return_value = {'Items': [{'findingId': 'f1'}]}
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import list_findings_by_run
        result = list_findings_by_run('run-1', 'p1')
    assert len(result) == 1


def test_list_findings_by_project():
    mock_table = MagicMock()
    mock_table.query.return_value = {'Items': [{'findingId': 'f1'}, {'findingId': 'f2'}]}
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import list_findings_by_project
        result = list_findings_by_project('p1')
    assert len(result) == 2


def test_put_item():
    mock_table = MagicMock()
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import put_item
        put_item('PSP-Projects', {'projectId': 'p1'})
    mock_table.put_item.assert_called_once_with(Item={'projectId': 'p1'})


def test_update_item():
    mock_table = MagicMock()
    mock_table.update_item.return_value = {'Attributes': {'projectId': 'p1', 'status': 'PASS'}}
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import update_item
        result = update_item('PSP-Projects', {'projectId': 'p1'}, {'status': 'PASS'})
    assert result['status'] == 'PASS'


def test_get_complex_fix_run():
    mock_table = MagicMock()
    mock_table.get_item.return_value = {'Item': {'fixRunId': 'fix-1'}}
    with patch('db.dynamodb') as mock_ddb:
        mock_ddb.Table.return_value = mock_table
        from db import get_complex_fix_run
        result = get_complex_fix_run('fix-1')
    assert result['fixRunId'] == 'fix-1'


# ── github_client ─────────────────────────────────────────────────────────────

def test_github_get_token():
    mock_sm = MagicMock()
    mock_sm.get_secret_value.return_value = {'SecretString': 'ghp_test_token'}
    with patch('boto3.client', return_value=mock_sm):
        from github_client import _get_github_token, _secret_cache
        _secret_cache.clear()
        token = _get_github_token()
    assert token == 'ghp_test_token'


def test_github_create_pr():
    mock_resp = MagicMock()
    mock_resp.read.return_value = b'{"html_url": "https://github.com/owner/repo/pull/1"}'
    mock_resp.__enter__ = lambda s: s
    mock_resp.__exit__ = MagicMock(return_value=False)

    with patch('github_client._get_github_token', return_value='ghp_test'), \
         patch('urllib.request.urlopen', return_value=mock_resp):
        from github_client import create_pull_request
        url = create_pull_request('owner/repo', 'Fix: test', 'body', 'fix/branch', 'main')
    assert 'github.com' in url


def test_github_get_default_branch_sha():
    mock_resp = MagicMock()
    mock_resp.read.return_value = b'{"object": {"sha": "abc123"}}'
    mock_resp.__enter__ = lambda s: s
    mock_resp.__exit__ = MagicMock(return_value=False)
    with patch('github_client._get_github_token', return_value='ghp_test'), \
         patch('urllib.request.urlopen', return_value=mock_resp):
        from github_client import get_default_branch_sha
        sha = get_default_branch_sha('owner/repo', 'main')
    assert sha == 'abc123'


def test_github_create_branch():
    mock_resp = MagicMock()
    mock_resp.read.return_value = b'{}'
    mock_resp.__enter__ = lambda s: s
    mock_resp.__exit__ = MagicMock(return_value=False)
    with patch('github_client._get_github_token', return_value='ghp_test'), \
         patch('urllib.request.urlopen', return_value=mock_resp):
        from github_client import create_branch
        create_branch('owner/repo', 'fix/branch', 'abc123')


def test_github_get_file_content():
    import base64
    content_b64 = base64.b64encode(b'print("hello")').decode()
    mock_resp = MagicMock()
    mock_resp.read.return_value = f'{{"content": "{content_b64}\\n", "sha": "file-sha"}}'.encode()
    mock_resp.__enter__ = lambda s: s
    mock_resp.__exit__ = MagicMock(return_value=False)
    with patch('github_client._get_github_token', return_value='ghp_test'), \
         patch('urllib.request.urlopen', return_value=mock_resp):
        from github_client import get_file_content
        content, sha = get_file_content('owner/repo', 'main.py', 'main')
    assert 'hello' in content
    assert sha == 'file-sha'


def test_github_update_file():
    mock_resp = MagicMock()
    mock_resp.read.return_value = b'{}'
    mock_resp.__enter__ = lambda s: s
    mock_resp.__exit__ = MagicMock(return_value=False)
    with patch('github_client._get_github_token', return_value='ghp_test'), \
         patch('urllib.request.urlopen', return_value=mock_resp):
        from github_client import update_file
        update_file('owner/repo', 'main.py', 'fix: update', 'new content', 'file-sha', 'fix/branch')


def test_github_http_error():
    import urllib.error
    with patch('github_client._get_github_token', return_value='ghp_test'), \
         patch('urllib.request.urlopen', side_effect=urllib.error.HTTPError(
             url='', code=404, msg='Not Found', hdrs=None, fp=None)):
        from github_client import get_default_branch_sha
        with pytest.raises(RuntimeError, match='GitHub API error'):
            get_default_branch_sha('owner/repo', 'nonexistent')


def test_github_token_cached():
    mock_sm = MagicMock()
    mock_sm.get_secret_value.return_value = {'SecretString': 'ghp_cached'}
    with patch('boto3.client', return_value=mock_sm):
        from github_client import _get_github_token, _secret_cache
        _secret_cache.clear()
        t1 = _get_github_token()
        t2 = _get_github_token()
    assert t1 == t2 == 'ghp_cached'
    mock_sm.get_secret_value.assert_called_once()
