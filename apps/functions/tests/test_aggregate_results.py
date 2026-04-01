"""Tests for aggregate_results Lambda handler."""
import sys
import os
import pytest
from unittest.mock import patch

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'aggregate_results'))


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def test_aggregate_all_pass():
    mock_run = {'runId': 'r1', 'status': 'RUNNING'}
    mock_project_runs = [
        {'runId': 'r1', 'projectId': 'p1', 'status': 'PASS', 'coverage': 85.0},
        {'runId': 'r1', 'projectId': 'p2', 'status': 'PASS', 'coverage': 90.0},
    ]
    with patch('handler.get_test_run', return_value=mock_run), \
         patch('handler.list_project_runs', return_value=mock_project_runs), \
         patch('handler.update_item') as mock_update:
        from handler import handler
        result = handler({'runId': 'r1'}, None)

    assert result['statusCode'] == 200
    assert result['status'] == 'COMPLETED'
    assert result['summary']['passed'] == 2
    assert result['summary']['failed'] == 0
    updates = mock_update.call_args[0][2]
    assert updates['avgCoverage'] == 87.5


def test_aggregate_with_failures():
    mock_run = {'runId': 'r1', 'status': 'RUNNING'}
    mock_project_runs = [
        {'runId': 'r1', 'projectId': 'p1', 'status': 'PASS'},
        {'runId': 'r1', 'projectId': 'p2', 'status': 'FAIL'},
    ]
    with patch('handler.get_test_run', return_value=mock_run), \
         patch('handler.list_project_runs', return_value=mock_project_runs), \
         patch('handler.update_item'):
        from handler import handler
        result = handler({'runId': 'r1'}, None)

    assert result['status'] == 'PARTIAL'
    assert result['summary']['failed'] == 1


def test_aggregate_setup_failure():
    mock_run = {'runId': 'r1'}
    mock_project_runs = [
        {'runId': 'r1', 'projectId': 'p1', 'status': 'SETUP_FAILURE'},
    ]
    with patch('handler.get_test_run', return_value=mock_run), \
         patch('handler.list_project_runs', return_value=mock_project_runs), \
         patch('handler.update_item'):
        from handler import handler
        result = handler({'runId': 'r1'}, None)

    assert result['status'] == 'PARTIAL'
    assert result['summary']['setupFailures'] == 1


def test_aggregate_missing_run_id():
    from handler import handler
    result = handler({}, None)
    assert result['statusCode'] == 400


def test_aggregate_run_not_found():
    with patch('handler.get_test_run', return_value=None):
        from handler import handler
        result = handler({'runId': 'nonexistent'}, None)
    assert result['statusCode'] == 404
