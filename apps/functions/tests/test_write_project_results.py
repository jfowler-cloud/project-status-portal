"""Tests for write_project_results Lambda handler."""
import sys
import os
import pytest
from unittest.mock import patch

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'write_project_results'))


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def _make_event(**kwargs):
    base = {'projectId': 'p1', 'runId': 'r1', 'status': 'PASS', 'overallCoverage': 87.5, 'findingsCount': 0}
    base.update(kwargs)
    return base


def test_write_pass():
    with patch('handler.get_project', return_value={'projectId': 'p1', 'consecutiveSetupFailures': 0}), \
         patch('handler.update_item') as mock_update:
        from handler import handler
        result = handler(_make_event(), None)
    assert result['statusCode'] == 200
    mock_update.assert_called_once()
    updates = mock_update.call_args[0][2]
    assert updates['lastRunStatus'] == 'PASS'
    assert updates['consecutiveSetupFailures'] == 0


def test_write_setup_failure_increments():
    with patch('handler.get_project', return_value={'projectId': 'p1', 'consecutiveSetupFailures': 1}), \
         patch('handler.update_item') as mock_update:
        from handler import handler
        result = handler(_make_event(status='SETUP_FAILURE'), None)
    assert result['statusCode'] == 200
    updates = mock_update.call_args[0][2]
    assert updates['consecutiveSetupFailures'] == 2
    assert 'disabled' not in updates


def test_write_setup_failure_auto_disable():
    """3rd consecutive setup failure disables the project."""
    with patch('handler.get_project', return_value={'projectId': 'p1', 'consecutiveSetupFailures': 2}), \
         patch('handler.update_item') as mock_update:
        from handler import handler
        handler(_make_event(status='SETUP_FAILURE'), None)
    updates = mock_update.call_args[0][2]
    assert updates['disabled'] is True
    assert updates['consecutiveSetupFailures'] == 3


def test_write_pass_resets_failures():
    with patch('handler.get_project', return_value={'projectId': 'p1', 'consecutiveSetupFailures': 2}), \
         patch('handler.update_item') as mock_update:
        from handler import handler
        handler(_make_event(status='PASS'), None)
    updates = mock_update.call_args[0][2]
    assert updates['consecutiveSetupFailures'] == 0


def test_write_missing_params():
    from handler import handler
    result = handler({'projectId': 'p1'}, None)
    assert result['statusCode'] == 400


def test_write_project_not_found():
    with patch('handler.get_project', return_value=None):
        from handler import handler
        result = handler(_make_event(), None)
    assert result['statusCode'] == 404
