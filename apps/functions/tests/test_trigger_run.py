"""Tests for trigger_run Lambda handler."""
import sys
import os
import pytest
from unittest.mock import MagicMock, patch

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'trigger_run'))


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def test_trigger_run_success():
    mock_sfn = MagicMock()
    mock_sfn.list_executions.return_value = {'executions': []}
    mock_sfn.start_execution.return_value = {}
    mock_table = MagicMock()

    with patch('handler.sfn', mock_sfn), \
         patch('handler.list_projects', return_value=[
             {'projectId': 'p1', 'githubRepo': 'owner/p1'},
             {'projectId': 'p2', 'githubRepo': 'owner/p2'},
         ]), \
         patch('handler.get_table', return_value=mock_table):
        from handler import handler
        result = handler({'triggeredBy': 'manual'}, None)

    assert result['statusCode'] == 200
    assert result['projectCount'] == 2
    mock_sfn.start_execution.assert_called_once()


def test_trigger_run_already_running():
    mock_sfn = MagicMock()
    mock_sfn.list_executions.return_value = {'executions': [{'executionArn': 'arn:...'}]}

    with patch('handler.sfn', mock_sfn):
        from handler import handler
        result = handler({}, None)

    assert result['statusCode'] == 429


def test_trigger_run_no_active_projects():
    mock_sfn = MagicMock()
    mock_sfn.list_executions.return_value = {'executions': []}

    with patch('handler.sfn', mock_sfn), \
         patch('handler.list_projects', return_value=[
             {'projectId': 'p1', 'githubRepo': 'owner/p1', 'disabled': True},
         ]):
        from handler import handler
        result = handler({}, None)

    assert result['statusCode'] == 200
    assert 'No active projects' in result['message']


def test_trigger_run_skips_disabled():
    mock_sfn = MagicMock()
    mock_sfn.list_executions.return_value = {'executions': []}
    mock_sfn.start_execution.return_value = {}
    mock_table = MagicMock()

    with patch('handler.sfn', mock_sfn), \
         patch('handler.list_projects', return_value=[
             {'projectId': 'p1', 'githubRepo': 'owner/p1'},
             {'projectId': 'p2', 'githubRepo': 'owner/p2', 'disabled': True},
         ]), \
         patch('handler.get_table', return_value=mock_table):
        from handler import handler
        result = handler({}, None)

    assert result['projectCount'] == 1
