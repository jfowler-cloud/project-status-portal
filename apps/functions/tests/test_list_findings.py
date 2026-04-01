"""Tests for list_findings Lambda handler."""
import sys
import os
import pytest
from unittest.mock import patch

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'list_findings'))


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def test_list_findings_by_run():
    mock_findings = [{'findingId': 'f1'}, {'findingId': 'f2'}]
    with patch('handler.list_findings_by_run', return_value=mock_findings):
        from handler import handler
        result = handler({'projectId': 'p1', 'runId': 'r1'}, None)
    assert result['statusCode'] == 200
    assert result['count'] == 2


def test_list_findings_by_project():
    mock_findings = [{'findingId': 'f1'}]
    with patch('handler.list_findings_by_project', return_value=mock_findings):
        from handler import handler
        result = handler({'projectId': 'p1'}, None)
    assert result['statusCode'] == 200
    assert result['count'] == 1


def test_list_findings_missing_project_id():
    from handler import handler
    result = handler({}, None)
    assert result['statusCode'] == 400


def test_list_findings_empty():
    with patch('handler.list_findings_by_project', return_value=[]):
        from handler import handler
        result = handler({'projectId': 'p1'}, None)
    assert result['count'] == 0
