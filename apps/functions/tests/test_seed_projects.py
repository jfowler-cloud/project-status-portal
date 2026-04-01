"""Tests for seed_projects Lambda handler."""
import sys
import os
import json
import pytest
from unittest.mock import MagicMock, patch
from pathlib import Path

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'seed_projects'))


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def _make_cfn_event(request_type='Create'):
    return {
        'RequestType': request_type,
        'ResponseURL': 'https://cloudformation.amazonaws.com/response',
        'StackId': 'arn:aws:cloudformation:us-east-1:123:stack/PSP/abc',
        'RequestId': 'req-123',
        'LogicalResourceId': 'SeedProjects',
        'PhysicalResourceId': 'seed-projects',
    }


_MOCK_CONFIG = {
    'projects': [
        {'id': 'p1', 'name': 'Project 1', 'githubRepo': 'owner/p1', 'branch': 'main',
         'priority': 'high', 'highlyUtilized': True, 'coverageDropThresholdPercent': 5},
        {'id': 'p2', 'name': 'Project 2', 'githubRepo': 'owner/p2'},
    ]
}


def _make_cfn_urlopen():
    mock_resp = MagicMock()
    mock_resp.__enter__ = lambda s: s
    mock_resp.__exit__ = MagicMock(return_value=False)
    return mock_resp


def test_seed_projects_create():
    mock_table = MagicMock()
    mock_path = MagicMock(spec=Path)
    mock_path.read_text.return_value = json.dumps(_MOCK_CONFIG)

    with patch('handler.get_table', return_value=mock_table), \
         patch('handler._CONFIG_PATH', mock_path), \
         patch('urllib.request.urlopen', return_value=_make_cfn_urlopen()):
        from handler import handler
        handler(_make_cfn_event('Create'), None)

    assert mock_table.put_item.call_count == 2
    seeded_ids = {c.kwargs['Item']['projectId'] for c in mock_table.put_item.call_args_list}
    assert seeded_ids == {'p1', 'p2'}


def test_seed_projects_update():
    mock_table = MagicMock()
    mock_path = MagicMock(spec=Path)
    mock_path.read_text.return_value = json.dumps(_MOCK_CONFIG)

    with patch('handler.get_table', return_value=mock_table), \
         patch('handler._CONFIG_PATH', mock_path), \
         patch('urllib.request.urlopen', return_value=_make_cfn_urlopen()):
        from handler import handler
        handler(_make_cfn_event('Update'), None)

    assert mock_table.put_item.call_count == 2


def test_seed_projects_delete():
    with patch('urllib.request.urlopen', return_value=_make_cfn_urlopen()):
        from handler import handler
        handler(_make_cfn_event('Delete'), None)


def test_seed_projects_error():
    mock_path = MagicMock(spec=Path)
    mock_path.read_text.return_value = json.dumps(_MOCK_CONFIG)

    with patch('handler.get_table', side_effect=RuntimeError('DDB error')), \
         patch('handler._CONFIG_PATH', mock_path), \
         patch('urllib.request.urlopen', return_value=_make_cfn_urlopen()) as mock_url:
        from handler import handler
        with pytest.raises(RuntimeError, match='DDB error'):
            handler(_make_cfn_event('Create'), None)

    call_args = mock_url.call_args[0][0]
    import urllib.request as ur
    assert isinstance(call_args, ur.Request)
    body = json.loads(call_args.data.decode())
    assert body['Status'] == 'FAILED'
