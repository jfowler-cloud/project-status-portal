"""Tests for manage_project Lambda handler."""
import sys
import os
from unittest.mock import patch, MagicMock

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'manage_project'))

import pytest


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


_BASE_PROJECT = {
    'projectId': 'project-one',
    'name': 'Project One',
    'githubRepo': 'owner/repo',
}

_FULL_PROJECT = {
    **_BASE_PROJECT,
    'branch': 'develop',
    'priority': 'high',
    'highlyUtilized': True,
    'testCommands': {'backend': 'pytest'},
    'coverageDropThresholdPercent': 8,
}


# --- create ---

def test_create_success():
    with patch('handler.put_item') as mock_put:
        from handler import handler
        result = handler({'action': 'create', 'project': _BASE_PROJECT}, None)

    assert result['statusCode'] == 200
    project = result['project']
    assert project['projectId'] == 'project-one'
    assert project['name'] == 'Project One'
    assert project['branch'] == 'main'          # default
    assert project['priority'] == 'medium'       # default
    assert project['highlyUtilized'] is False    # default
    assert project['disabled'] is False
    assert project['consecutiveSetupFailures'] == 0
    assert 'createdAt' in project
    mock_put.assert_called_once()


def test_create_with_optional_fields():
    with patch('handler.put_item'):
        from handler import handler
        result = handler({'action': 'create', 'project': _FULL_PROJECT}, None)

    assert result['statusCode'] == 200
    project = result['project']
    assert project['branch'] == 'develop'
    assert project['priority'] == 'high'
    assert project['highlyUtilized'] is True
    assert project['coverageDropThresholdPercent'] == 8


def test_create_missing_required_fields():
    from handler import handler
    result = handler({'action': 'create', 'project': {'projectId': 'project-one'}}, None)
    assert result['statusCode'] == 400
    assert 'Missing fields' in result['error']


def test_create_invalid_project_id():
    from handler import handler
    result = handler({'action': 'create', 'project': {'projectId': 'P1!', 'name': 'Bad', 'githubRepo': 'o/r'}}, None)
    assert result['statusCode'] == 400
    assert 'projectId' in result['error']


def test_create_empty_project():
    from handler import handler
    result = handler({'action': 'create', 'project': {}}, None)
    assert result['statusCode'] == 400


# --- update ---

def test_update_success():
    updated = {**_BASE_PROJECT, 'name': 'Renamed'}
    with patch('handler.get_project', return_value=_BASE_PROJECT), \
         patch('handler.update_item', return_value=updated):
        from handler import handler
        result = handler({'action': 'update', 'project': {'projectId': 'project-one', 'name': 'Renamed'}}, None)

    assert result['statusCode'] == 200
    assert result['project']['name'] == 'Renamed'


def test_update_missing_project_id():
    from handler import handler
    result = handler({'action': 'update', 'project': {'name': 'x'}}, None)
    assert result['statusCode'] == 400
    assert 'projectId' in result['error']


def test_update_project_not_found():
    with patch('handler.get_project', return_value=None):
        from handler import handler
        result = handler({'action': 'update', 'project': {'projectId': 'missing'}}, None)
    assert result['statusCode'] == 404
    assert 'not found' in result['error']


def test_update_no_valid_fields():
    with patch('handler.get_project', return_value=_BASE_PROJECT):
        from handler import handler
        result = handler({'action': 'update', 'project': {'projectId': 'project-one', 'unknownKey': 'x'}}, None)
    assert result['statusCode'] == 400
    assert 'No updatable fields' in result['error']


# --- delete ---

def test_delete_success():
    mock_table = MagicMock()
    with patch('handler.get_table', return_value=mock_table):
        from handler import handler
        result = handler({'action': 'delete', 'projectId': 'project-one'}, None)

    assert result['statusCode'] == 200
    assert result['projectId'] == 'project-one'
    mock_table.delete_item.assert_called_once_with(Key={'projectId': 'project-one'})


def test_delete_missing_project_id():
    from handler import handler
    result = handler({'action': 'delete'}, None)
    assert result['statusCode'] == 400
    assert 'projectId' in result['error']


# --- toggle ---

def test_toggle_disable():
    updated = {**_BASE_PROJECT, 'disabled': True}
    with patch('handler.update_item', return_value=updated) as mock_update:
        from handler import handler
        result = handler({'action': 'toggle', 'projectId': 'project-one', 'disabled': True}, None)

    assert result['statusCode'] == 200
    call_updates = mock_update.call_args[0][2]
    assert call_updates == {'disabled': True}   # no reset of consecutiveSetupFailures


def test_toggle_enable_resets_failures():
    updated = {**_BASE_PROJECT, 'disabled': False, 'consecutiveSetupFailures': 0}
    with patch('handler.update_item', return_value=updated) as mock_update:
        from handler import handler
        result = handler({'action': 'toggle', 'projectId': 'project-one', 'disabled': False}, None)

    assert result['statusCode'] == 200
    call_updates = mock_update.call_args[0][2]
    assert call_updates['disabled'] is False
    assert call_updates['consecutiveSetupFailures'] == 0


def test_toggle_missing_project_id():
    from handler import handler
    result = handler({'action': 'toggle', 'disabled': True}, None)
    assert result['statusCode'] == 400


def test_toggle_missing_disabled():
    from handler import handler
    result = handler({'action': 'toggle', 'projectId': 'project-one'}, None)
    assert result['statusCode'] == 400


# --- unknown action ---

def test_unknown_action():
    from handler import handler
    result = handler({'action': 'explode'}, None)
    assert result['statusCode'] == 400
    assert 'Unknown action' in result['error']


def test_no_action():
    from handler import handler
    result = handler({}, None)
    assert result['statusCode'] == 400
