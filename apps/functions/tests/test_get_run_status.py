"""Tests for get_run_status Lambda handler."""
import sys
import os
import pytest
from unittest.mock import patch

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'get_run_status'))


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def test_get_run_status_success():
    mock_run = {'runId': 'r1', 'status': 'RUNNING'}
    mock_project_runs = [
        {'runId': 'r1', 'projectId': 'p1', 'status': 'PASS'},
        {'runId': 'r1', 'projectId': 'p2', 'status': 'RUNNING'},
    ]
    with patch('handler.get_test_run', return_value=mock_run), \
         patch('handler.list_project_runs', return_value=mock_project_runs):
        from handler import handler
        result = handler({'runId': 'r1'}, None)

    assert result['statusCode'] == 200
    assert result['run']['runId'] == 'r1'
    assert len(result['projectRuns']) == 2


def test_get_run_status_not_found():
    with patch('handler.get_test_run', return_value=None):
        from handler import handler
        result = handler({'runId': 'nonexistent'}, None)
    assert result['statusCode'] == 404


def test_get_run_status_missing_run_id():
    from handler import handler
    result = handler({}, None)
    assert result['statusCode'] == 400
