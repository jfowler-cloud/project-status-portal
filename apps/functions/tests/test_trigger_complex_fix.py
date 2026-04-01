"""Tests for trigger_complex_fix Lambda handler."""
import sys
import os
import pytest
from unittest.mock import MagicMock, patch

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'trigger_complex_fix'))


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def _make_event(project_id='p1', run_id='r1', finding_id='f1'):
    return {'projectId': project_id, 'runId': run_id, 'findingId': finding_id}


def test_trigger_complex_fix_success():
    mock_cb = MagicMock()
    mock_cb.start_build.return_value = {'build': {'id': 'PSP-ComplexFixAgent:abc123'}}

    with patch('handler.codebuild', mock_cb), \
         patch('handler._has_running_complex_fix', return_value=False), \
         patch('handler.put_item') as mock_put:
        from handler import handler
        result = handler(_make_event(), None)

    assert result['statusCode'] == 200
    assert 'fixRunId' in result
    mock_cb.start_build.assert_called_once()
    mock_put.assert_called_once()


def test_trigger_complex_fix_already_running():
    with patch('handler._has_running_complex_fix', return_value=True):
        from handler import handler
        result = handler(_make_event(), None)

    assert result['statusCode'] == 409


def test_trigger_complex_fix_missing_params():
    from handler import handler
    result = handler({'projectId': 'p1'}, None)
    assert result['statusCode'] == 400


def test_has_running_complex_fix_true():
    mock_table = MagicMock()
    mock_table.query.return_value = {'Items': [{'fixRunId': 'fix-1'}]}
    with patch('handler.get_table', return_value=mock_table):
        from handler import _has_running_complex_fix
        assert _has_running_complex_fix('p1') is True


def test_has_running_complex_fix_false():
    mock_table = MagicMock()
    mock_table.query.return_value = {'Items': []}
    with patch('handler.get_table', return_value=mock_table):
        from handler import _has_running_complex_fix
        assert _has_running_complex_fix('p1') is False
