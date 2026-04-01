"""Tests for slack_notify Lambda handler."""
import sys
import os
import pytest
from unittest.mock import MagicMock, patch

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'slack_notify'))


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def test_slack_notify_success():
    mock_resp = MagicMock()
    mock_resp.read.return_value = b'ok'
    mock_resp.__enter__ = lambda s: s
    mock_resp.__exit__ = MagicMock(return_value=False)

    with patch('handler._get_webhook_url', return_value='https://hooks.slack.com/test'), \
         patch('urllib.request.urlopen', return_value=mock_resp):
        from handler import handler
        result = handler({
            'runId': 'r1',
            'status': 'PASS',
            'summary': {'passed': 4, 'failed': 0, 'total': 4},
            'avgCoverage': 88.5,
        }, None)

    assert result['statusCode'] == 200


def test_slack_notify_fail_status():
    mock_resp = MagicMock()
    mock_resp.read.return_value = b'ok'
    mock_resp.__enter__ = lambda s: s
    mock_resp.__exit__ = MagicMock(return_value=False)

    with patch('handler._get_webhook_url', return_value='https://hooks.slack.com/test'), \
         patch('urllib.request.urlopen', return_value=mock_resp):
        from handler import handler
        result = handler({'runId': 'r1', 'status': 'FAIL', 'summary': {}}, None)

    assert result['statusCode'] == 200


def test_slack_notify_webhook_error():
    with patch('handler._get_webhook_url', side_effect=RuntimeError('SSM error')):
        from handler import handler
        result = handler({'runId': 'r1', 'status': 'PASS', 'summary': {}}, None)
    assert result['statusCode'] == 500


def test_get_webhook_url_cached():
    mock_ssm = MagicMock()
    mock_ssm.get_parameter.return_value = {'Parameter': {'Value': 'https://hooks.slack.com/test'}}
    with patch('handler.ssm', mock_ssm):
        from handler import _get_webhook_url, _webhook_cache
        _webhook_cache.clear()
        url = _get_webhook_url()
        # Second call should use cache
        url2 = _get_webhook_url()
    assert url == url2
    mock_ssm.get_parameter.assert_called_once()


def test_build_blocks_no_coverage():
    from handler import _build_blocks
    blocks = _build_blocks('run-abc123', 'PASS', {'passed': 3, 'total': 3, 'failed': 0}, None)
    assert any('N/A' in str(b) for b in blocks)
