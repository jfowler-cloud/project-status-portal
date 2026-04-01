"""Tests for update_config Lambda handler."""
import sys
import os
from unittest.mock import patch

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'update_config'))

import pytest

@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def _make_table(existing=True):
    item = {'configId': 'global', 'findings': {}} if existing else None
    return type('T', (), {
        'get_item': lambda self, **kw: {'Item': item} if item else {}
    })()


def test_update_config_success():
    updated = {'configId': 'global', 'findings': {'coverageDropThresholdPercent': 10}}
    with patch('handler.get_table', return_value=_make_table()), \
         patch('handler.update_item', return_value=updated):
        from handler import handler
        result = handler({'updates': {'findings': {'coverageDropThresholdPercent': 10}}}, None)

    assert result['statusCode'] == 200
    assert result['config']['findings']['coverageDropThresholdPercent'] == 10


def test_update_config_missing_updates():
    from handler import handler
    result = handler({}, None)
    assert result['statusCode'] == 400
    assert 'required' in result['error']


def test_update_config_updates_not_dict():
    from handler import handler
    result = handler({'updates': 'not-a-dict'}, None)
    assert result['statusCode'] == 400


def test_update_config_unknown_key():
    from handler import handler
    result = handler({'updates': {'unknownKey': 'value'}}, None)
    assert result['statusCode'] == 400
    assert 'Unknown' in result['error']


def test_update_config_not_initialised():
    with patch('handler.get_table', return_value=_make_table(existing=False)):
        from handler import handler
        result = handler({'updates': {'slack': {'webhookUrl': 'x'}}}, None)

    assert result['statusCode'] == 404
    assert 'seed' in result['error'].lower()
