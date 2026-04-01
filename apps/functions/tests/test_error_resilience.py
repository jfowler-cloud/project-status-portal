"""Error resilience tests: verify handlers gracefully handle infrastructure failures.

Tests DynamoDB failures, Step Functions errors, CodeBuild errors, and S3 errors
across all critical Lambda handlers.
"""
import os
import sys
import pytest
from unittest.mock import MagicMock, patch
from botocore.exceptions import ClientError

_BASE = os.path.dirname(__file__)


def _client_error(msg: str = 'TestError') -> ClientError:
    """Create a ClientError for testing."""
    return ClientError({'Error': {'Code': 'TestException', 'Message': msg}}, 'TestOperation')


# ── trigger_run error scenarios ──────────────────────────────────────────────

class TestTriggerRunErrors:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'trigger_run'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_sfn_list_executions_failure_allows_run(self):
        """If SFN list_executions fails, allow the run to proceed."""
        mock_sfn = MagicMock()
        mock_sfn.list_executions.side_effect = _client_error('SFN unavailable')
        mock_sfn.start_execution.return_value = {}
        mock_table = MagicMock()

        with patch('handler.sfn', mock_sfn), \
             patch('handler.list_projects', return_value=[
                 {'projectId': 'p1', 'githubRepo': 'o/p1'},
             ]), \
             patch('handler.get_table', return_value=mock_table):
            from handler import handler
            result = handler({}, None)

        assert result['statusCode'] == 200

    def test_dynamodb_put_failure_returns_500(self):
        """If DynamoDB put_item fails, return 500."""
        mock_sfn = MagicMock()
        mock_sfn.list_executions.return_value = {'executions': []}
        mock_table = MagicMock()
        mock_table.put_item.side_effect = _client_error('DynamoDB throttled')

        with patch('handler.sfn', mock_sfn), \
             patch('handler.list_projects', return_value=[
                 {'projectId': 'p1', 'githubRepo': 'o/p1'},
             ]), \
             patch('handler.get_table', return_value=mock_table):
            from handler import handler
            result = handler({}, None)

        assert result['statusCode'] == 500
        assert 'error' in result

    def test_sfn_start_execution_failure_returns_500(self):
        """If SFN start_execution fails, return 500."""
        mock_sfn = MagicMock()
        mock_sfn.list_executions.return_value = {'executions': []}
        mock_sfn.start_execution.side_effect = _client_error('SFN start failed')
        mock_table = MagicMock()

        with patch('handler.sfn', mock_sfn), \
             patch('handler.list_projects', return_value=[
                 {'projectId': 'p1', 'githubRepo': 'o/p1'},
             ]), \
             patch('handler.get_table', return_value=mock_table):
            from handler import handler
            result = handler({}, None)

        assert result['statusCode'] == 500
        assert 'workflow' in result['error'].lower()


# ── trigger_complex_fix error scenarios ──────────────────────────────────────

class TestTriggerComplexFixErrors:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'trigger_complex_fix'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_running_check_failure_allows_fix(self):
        """If DynamoDB query for running fixes fails, allow fix to proceed."""
        mock_codebuild = MagicMock()
        mock_codebuild.start_build.return_value = {'build': {'id': 'build-1'}}
        mock_table = MagicMock()
        mock_table.query.side_effect = _client_error('DynamoDB error')

        with patch('handler.codebuild', mock_codebuild), \
             patch('handler.get_table', return_value=mock_table), \
             patch('handler.put_item'):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'findingId': 'f1',
            }, None)

        assert result['statusCode'] == 200

    def test_codebuild_start_failure_returns_500(self):
        """If CodeBuild start_build fails, return 500."""
        mock_codebuild = MagicMock()
        mock_codebuild.start_build.side_effect = _client_error('CodeBuild error')
        mock_table = MagicMock()
        mock_table.query.return_value = {'Items': []}

        with patch('handler.codebuild', mock_codebuild), \
             patch('handler.get_table', return_value=mock_table):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'findingId': 'f1',
            }, None)

        assert result['statusCode'] == 500
        assert 'build' in result['error'].lower()

    def test_put_item_failure_after_build_start(self):
        """If DynamoDB write fails after CodeBuild starts, return 500 with buildId."""
        mock_codebuild = MagicMock()
        mock_codebuild.start_build.return_value = {'build': {'id': 'build-xyz'}}
        mock_table = MagicMock()
        mock_table.query.return_value = {'Items': []}

        with patch('handler.codebuild', mock_codebuild), \
             patch('handler.get_table', return_value=mock_table), \
             patch('handler.put_item', side_effect=_client_error('DynamoDB write failed')):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'findingId': 'f1',
            }, None)

        assert result['statusCode'] == 500
        assert result['buildId'] == 'build-xyz'


# ── write_project_results error scenarios ────────────────────────────────────

class TestWriteProjectResultsErrors:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'write_project_results'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_get_project_failure_returns_500(self):
        """If DynamoDB read fails, return 500."""
        with patch('handler.get_project', side_effect=_client_error('DynamoDB read error')):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'status': 'PASS',
            }, None)

        assert result['statusCode'] == 500
        assert 'error' in result

    def test_update_item_failure_returns_500(self):
        """If DynamoDB update fails, return 500."""
        project = {'projectId': 'p1', 'consecutiveSetupFailures': 0}
        with patch('handler.get_project', return_value=project), \
             patch('handler.update_item', side_effect=_client_error('DynamoDB write error')):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'status': 'PASS',
            }, None)

        assert result['statusCode'] == 500
        assert 'error' in result


# ── aggregate_results error scenarios ────────────────────────────────────────

class TestAggregateResultsErrors:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'aggregate_results'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_get_test_run_failure_returns_500(self):
        """If DynamoDB read for run fails, return 500."""
        with patch('handler.get_test_run', side_effect=_client_error('DynamoDB error')):
            from handler import handler
            result = handler({'runId': 'r1'}, None)

        assert result['statusCode'] == 500
        assert 'error' in result

    def test_list_project_runs_failure_returns_500(self):
        """If DynamoDB query for project runs fails, return 500."""
        mock_run = {'runId': 'r1', 'status': 'RUNNING'}
        with patch('handler.get_test_run', return_value=mock_run), \
             patch('handler.list_project_runs', side_effect=_client_error('DynamoDB query error')):
            from handler import handler
            result = handler({'runId': 'r1'}, None)

        assert result['statusCode'] == 500
        assert 'error' in result

    def test_update_item_failure_returns_500(self):
        """If DynamoDB update fails after aggregation, return 500."""
        mock_run = {'runId': 'r1', 'status': 'RUNNING'}
        mock_project_runs = [{'projectId': 'p1', 'status': 'PASS', 'coverage': 90.0}]
        with patch('handler.get_test_run', return_value=mock_run), \
             patch('handler.list_project_runs', return_value=mock_project_runs), \
             patch('handler.update_item', side_effect=_client_error('DynamoDB update error')):
            from handler import handler
            result = handler({'runId': 'r1'}, None)

        assert result['statusCode'] == 500
        assert 'error' in result


# ── parse_test_results error scenarios ───────────────────────────────────────

class TestParseTestResultsErrors:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'parse_test_results'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_finding_write_failure_does_not_crash(self):
        """If DynamoDB put_item fails for a finding, handler continues."""
        def fake_read(key):
            if 'backend-results' in key:
                return {'summary': {'passed': 8, 'failed': 2, 'total': 10}}
            return None

        with patch('handler._read_s3_json', side_effect=fake_read), \
             patch('handler.put_item', side_effect=_client_error('DynamoDB error')):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'previousCoverage': 0,
            }, None)

        # Handler should not crash — findingsCount should be 0 since write failed
        assert result['statusCode'] == 200
        assert result['findingsCount'] == 0

    def test_coverage_drop_write_failure_does_not_crash(self):
        """If DynamoDB write fails for coverage drop finding, handler continues."""
        def fake_read(key):
            if 'backend-coverage' in key:
                return {'totals': {'percent_covered': 75.0}}
            return None

        with patch('handler._read_s3_json', side_effect=fake_read), \
             patch('handler.put_item', side_effect=_client_error('DynamoDB error')):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'previousCoverage': 90.0,
            }, None)

        assert result['statusCode'] == 200
        assert result['findingsCount'] == 0

    def test_s3_read_returns_none_on_error(self):
        """_read_s3_json returns None when S3 raises an exception."""
        from handler import _read_s3_json
        mock_s3 = MagicMock()
        mock_s3.get_object.side_effect = _client_error('AccessDenied')

        with patch('handler.s3', mock_s3):
            result = _read_s3_json('some/key.json')

        assert result is None
