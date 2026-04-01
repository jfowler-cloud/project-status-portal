"""Tests for get_config Lambda handler."""
import sys
import os
from unittest.mock import patch

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'get_config'))


import pytest

@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def test_get_config_success():
    mock_config = {
        'configId': 'global',
        'schedules': {'dailyCheck': 'cron(0 9 * * ? *)'},
        'findings': {'coverageDropThresholdPercent': 5},
    }
    mock_table = mock_table = type('T', (), {
        'get_item': lambda self, **kw: {'Item': mock_config}
    })()
    with patch('handler.get_table', return_value=mock_table):
        from handler import handler
        result = handler({}, None)

    assert result['statusCode'] == 200
    assert result['config']['configId'] == 'global'
    assert result['config']['schedules']['dailyCheck'] == 'cron(0 9 * * ? *)'


def test_get_config_not_found():
    mock_table = type('T', (), {
        'get_item': lambda self, **kw: {}
    })()
    with patch('handler.get_table', return_value=mock_table):
        from handler import handler
        result = handler({}, None)

    assert result['statusCode'] == 404
    assert 'not found' in result['error'].lower()
