"""Tests for parse_test_results Lambda handler."""
import sys
import os
import pytest
from unittest.mock import patch

_HANDLER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'parse_test_results'))


@pytest.fixture(autouse=True)
def _set_path():
    sys.path.insert(0, _HANDLER_DIR)
    yield
    if _HANDLER_DIR in sys.path:
        sys.path.remove(_HANDLER_DIR)


def _make_event(**kwargs):
    base = {'projectId': 'p1', 'runId': 'r1', 'previousCoverage': 80.0}
    base.update(kwargs)
    return base


def _make_pytest_json(passed=10, failed=0, total=10):
    return {'summary': {'passed': passed, 'failed': failed, 'total': total, 'errors': 0}, 'duration': 1.5}


def _make_vitest_json(passed=5, failed=0, total=5):
    return {'numPassedTests': passed, 'numFailedTests': failed, 'numTotalTests': total}


def _make_playwright_json(passed=8, failed=0, total=8):
    return {'stats': {'expected': passed, 'unexpected': failed, 'timedOut': 0, 'total': total, 'duration': 2000}}


def _make_coverage_json(pct=85.0):
    return {'totals': {'percent_covered': pct}}


def test_parse_all_pass():
    """All suites pass, no coverage drop — no findings."""
    def mock_read_s3(key):
        if 'backend-results' in key:
            return _make_pytest_json()
        if 'backend-coverage' in key:
            return _make_coverage_json(85.0)
        if 'frontend-results' in key:
            # Include testResults to exercise the endTime branch
            data = _make_vitest_json()
            data['testResults'] = [{'endTime': 1000}]
            return data
        if 'frontend-coverage' in key:
            return _make_coverage_json(90.0)
        if 'e2e-results' in key:
            return _make_playwright_json()
        return None

    with patch('handler._read_s3_json', side_effect=mock_read_s3), \
         patch('handler.put_item') as mock_put:
        from handler import handler
        result = handler(_make_event(previousCoverage=80.0), None)

    assert result['statusCode'] == 200
    assert result['findingsCount'] == 0
    mock_put.assert_not_called()


def test_parse_backend_failure():
    """Backend test failure creates a finding."""
    def mock_read_s3(key):
        if 'backend-results' in key:
            return _make_pytest_json(passed=8, failed=2, total=10)
        if 'backend-coverage' in key:
            return _make_coverage_json(85.0)
        return None

    with patch('handler._read_s3_json', side_effect=mock_read_s3), \
         patch('handler.put_item') as mock_put:
        from handler import handler
        result = handler(_make_event(), None)

    assert result['findingsCount'] >= 1
    mock_put.assert_called()


def test_parse_coverage_drop():
    """Coverage drop >= threshold creates a finding."""
    def mock_read_s3(key):
        if 'backend-results' in key:
            return _make_pytest_json()
        if 'backend-coverage' in key:
            return _make_coverage_json(70.0)  # was 80, now 70 = 10% drop
        if 'frontend-results' in key:
            return _make_vitest_json()
        if 'frontend-coverage' in key:
            return _make_coverage_json(70.0)
        return None

    with patch('handler._read_s3_json', side_effect=mock_read_s3), \
         patch('handler.put_item'):
        from handler import handler
        result = handler(_make_event(previousCoverage=80.0), None)

    assert result['findingsCount'] >= 1


def test_parse_missing_params():
    from handler import handler
    result = handler({'projectId': 'p1'}, None)
    assert result['statusCode'] == 400


def test_parse_no_artifacts():
    """Missing S3 artifacts returns 200 with 0 findings."""
    with patch('handler._read_s3_json', return_value=None), \
         patch('handler.put_item'):
        from handler import handler
        result = handler(_make_event(), None)
    assert result['statusCode'] == 200


def test_parse_e2e_failure():
    """E2E test failure creates a finding."""
    def mock_read_s3(key):
        if 'e2e-results' in key:
            return _make_playwright_json(passed=5, failed=3, total=8)
        return None

    with patch('handler._read_s3_json', side_effect=mock_read_s3), \
         patch('handler.put_item'):
        from handler import handler
        result = handler(_make_event(), None)

    assert result['findingsCount'] >= 1


def test_parse_vitest_empty_test_results():
    """_parse_vitest_json with empty testResults list."""
    from handler import _parse_vitest_json
    data = {'numPassedTests': 5, 'numFailedTests': 0, 'numTotalTests': 5, 'testResults': []}
    summary = _parse_vitest_json(data)
    assert summary['passed'] == 5
    assert summary['duration'] == 0


def test_parse_coverage_missing_totals():
    """_parse_coverage_json with missing totals returns 0."""
    from handler import _parse_coverage_json
    assert _parse_coverage_json({}) == 0.0
