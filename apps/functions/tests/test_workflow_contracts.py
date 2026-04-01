"""Contract tests: verify data shapes passed between Lambdas through Step Functions.

The Step Functions workflow chain is:
  trigger_run → [Map] → parse_test_results → write_project_results → aggregate_results

These tests validate that each Lambda's output contains the fields its downstream
consumer expects, catching integration bugs that unit tests can't.
"""
import json
import os
import sys
import pytest
from unittest.mock import MagicMock, patch

_BASE = os.path.dirname(__file__)

# ── Contract: trigger_run output → Step Functions input ──────────────────────

class TestTriggerRunSfnContract:
    """trigger_run starts Step Functions; the SFN input must have runId and projects."""

    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'trigger_run'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_sfn_input_contains_all_required_fields(self):
        mock_sfn = MagicMock()
        mock_sfn.list_executions.return_value = {'executions': []}
        captured = {}
        mock_sfn.start_execution.side_effect = lambda **kw: captured.update(kw)
        mock_table = MagicMock()

        projects = [
            {'projectId': 'p1', 'githubRepo': 'org/p1', 'branch': 'main', 'sourceType': 'github'},
            {'projectId': 'p2', 'githubRepo': '', 'branch': 'develop', 'sourceType': 'codecommit',
             'codecommitRepo': 'p2-cc', 'codecommitRegion': 'us-west-2'},
        ]

        with patch('handler.sfn', mock_sfn), \
             patch('handler.list_projects', return_value=projects), \
             patch('handler.get_table', return_value=mock_table):
            from handler import handler
            result = handler({}, None)

        assert result['statusCode'] == 200
        sfn_input = json.loads(captured['input'])

        # Top-level fields
        assert 'runId' in sfn_input
        assert 'projects' in sfn_input
        assert 'triggeredBy' in sfn_input
        assert len(sfn_input['projects']) == 2

        # Per-project fields needed by CodeBuild + parse_test_results
        for project in sfn_input['projects']:
            assert 'projectId' in project
            assert 'githubRepo' in project
            assert 'branch' in project
            assert project['branch']  # must be non-empty
            assert 'sourceType' in project
            assert 'codecommitRepo' in project
            assert 'codecommitRegion' in project

    def test_branch_defaults_to_main_when_missing(self):
        mock_sfn = MagicMock()
        mock_sfn.list_executions.return_value = {'executions': []}
        captured = {}
        mock_sfn.start_execution.side_effect = lambda **kw: captured.update(kw)
        mock_table = MagicMock()

        projects = [
            {'projectId': 'p1', 'githubRepo': 'org/p1'},  # no branch field
        ]

        with patch('handler.sfn', mock_sfn), \
             patch('handler.list_projects', return_value=projects), \
             patch('handler.get_table', return_value=mock_table):
            from handler import handler
            handler({}, None)

        sfn_input = json.loads(captured['input'])
        assert sfn_input['projects'][0]['branch'] == 'main'

    def test_targeted_run_filters_to_single_project(self):
        mock_sfn = MagicMock()
        mock_sfn.list_executions.return_value = {'executions': []}
        captured = {}
        mock_sfn.start_execution.side_effect = lambda **kw: captured.update(kw)
        mock_table = MagicMock()

        projects = [
            {'projectId': 'p1', 'githubRepo': 'org/p1'},
            {'projectId': 'p2', 'githubRepo': 'org/p2'},
        ]

        with patch('handler.sfn', mock_sfn), \
             patch('handler.list_projects', return_value=projects), \
             patch('handler.get_table', return_value=mock_table):
            from handler import handler
            handler({'projectId': 'p1'}, None)

        sfn_input = json.loads(captured['input'])
        assert len(sfn_input['projects']) == 1
        assert sfn_input['projects'][0]['projectId'] == 'p1'


# ── Contract: parse_test_results output → write_project_results input ────────

class TestParseToWriteContract:
    """parse_test_results output must include fields write_project_results needs."""

    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'parse_test_results'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_output_has_required_fields(self):
        def fake_read(key):
            if 'backend-results' in key:
                return {'summary': {'passed': 10, 'failed': 0, 'total': 10}}
            if 'backend-coverage' in key:
                return {'totals': {'percent_covered': 95.0}}
            if 'frontend-results' in key:
                return {'numPassedTests': 20, 'numFailedTests': 0, 'numTotalTests': 20}
            if 'frontend-coverage' in key:
                return {'totals': {'percent_covered': 90.0}}
            return None

        with patch('handler._read_s3_json', side_effect=fake_read), \
             patch('handler.put_item'):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'run-123',
                'buildId': 'b1', 'previousCoverage': 90.0,
            }, None)

        # Fields write_project_results expects
        assert result['statusCode'] == 200
        assert 'projectId' in result
        assert 'runId' in result
        assert 'status' in result
        assert result['status'] in ('PASSED', 'FAILED', 'NO_RESULTS')
        assert 'overallCoverage' in result
        assert 'findingsCount' in result
        assert isinstance(result['overallCoverage'], (int, float))
        assert isinstance(result['findingsCount'], int)

    def test_output_coverage_none_when_no_data(self):
        with patch('handler._read_s3_json', return_value=None), \
             patch('handler.put_item'):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'run-123', 'previousCoverage': 0,
            }, None)

        assert result['status'] == 'NO_RESULTS'
        assert result['overallCoverage'] == 0
        assert result['findingsCount'] == 0

    def test_findings_have_required_schema(self):
        """Findings written to DynamoDB must have all required attributes."""
        def fake_read(key):
            if 'backend-results' in key:
                return {'summary': {'passed': 8, 'failed': 2, 'total': 10}}
            return None

        written = []
        with patch('handler._read_s3_json', side_effect=fake_read), \
             patch('handler.put_item', side_effect=lambda t, item: written.append(item)):
            from handler import handler
            handler({
                'projectId': 'p1', 'runId': 'run-123', 'previousCoverage': 0,
            }, None)

        assert len(written) == 1
        finding = written[0]
        for field in ('findingId', 'runId', 'projectId', 'type', 'severity',
                      'title', 'description', 'autoFixable', 'createdAt'):
            assert field in finding, f'Missing required finding field: {field}'

    def test_s3_key_patterns_match_buildspec(self):
        """S3 keys follow the {runId}/{projectId}/*.json convention."""
        read_keys = []
        with patch('handler._read_s3_json', side_effect=lambda k: read_keys.append(k) or None), \
             patch('handler.put_item'):
            from handler import handler
            handler({
                'projectId': 'my-proj', 'runId': 'run-abc', 'previousCoverage': 0,
            }, None)

        prefix = 'run-abc/my-proj/'
        expected_files = [
            'backend-results.json', 'backend-coverage.json',
            'frontend-results.json', 'frontend-coverage.json',
            'e2e-results.json',
        ]
        for f in expected_files:
            assert f'{prefix}{f}' in read_keys, f'Missing S3 key: {prefix}{f}'

    def test_coverage_drop_creates_critical_finding(self):
        def fake_read(key):
            if 'backend-coverage' in key:
                return {'totals': {'percent_covered': 80.0}}
            return None

        written = []
        with patch('handler._read_s3_json', side_effect=fake_read), \
             patch('handler.put_item', side_effect=lambda t, item: written.append(item)):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'run-123', 'previousCoverage': 90.0,
            }, None)

        assert result['findingsCount'] == 1
        assert written[0]['type'] == 'COVERAGE_DROP'
        assert written[0]['severity'] == 'CRITICAL'  # >=10% drop


# ── Contract: write_project_results output → aggregate_results input ─────────

class TestWriteToAggregateContract:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'write_project_results'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_output_has_project_status(self):
        project = {'projectId': 'p1', 'consecutiveSetupFailures': 0}
        with patch('handler.get_project', return_value=project), \
             patch('handler.update_item'):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'run-123',
                'status': 'PASS', 'overallCoverage': 92.5,
            }, None)

        assert result['statusCode'] == 200
        assert result['projectId'] == 'p1'
        assert result['status'] in ('PASS', 'FAIL', 'SETUP_FAILURE')

    def test_setup_failure_auto_disables_after_threshold(self):
        project = {'projectId': 'p1', 'consecutiveSetupFailures': 2}
        captured = {}
        with patch('handler.get_project', return_value=project), \
             patch('handler.update_item', side_effect=lambda t, k, u: captured.update(u)):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'run-123', 'status': 'SETUP_FAILURE',
            }, None)

        assert result['status'] == 'SETUP_FAILURE'
        assert captured['consecutiveSetupFailures'] == 3
        assert captured.get('disabled') is True

    def test_success_resets_consecutive_failures(self):
        project = {'projectId': 'p1', 'consecutiveSetupFailures': 2}
        captured = {}
        with patch('handler.get_project', return_value=project), \
             patch('handler.update_item', side_effect=lambda t, k, u: captured.update(u)):
            from handler import handler
            handler({
                'projectId': 'p1', 'runId': 'run-123',
                'status': 'PASS', 'overallCoverage': 90.0,
            }, None)

        assert captured['consecutiveSetupFailures'] == 0


# ── Contract: aggregate_results reads project runs ───────────────────────────

class TestAggregateContract:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'aggregate_results'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_all_pass(self):
        run = {'runId': 'r1', 'status': 'RUNNING'}
        project_runs = [
            {'projectId': 'p1', 'status': 'PASS', 'coverage': 95.0},
            {'projectId': 'p2', 'status': 'PASS', 'coverage': 85.0},
        ]
        with patch('handler.get_test_run', return_value=run), \
             patch('handler.list_project_runs', return_value=project_runs), \
             patch('handler.update_item'):
            from handler import handler
            result = handler({'runId': 'r1'}, None)

        assert result['status'] == 'COMPLETED'
        assert result['summary']['total'] == 2
        assert result['summary']['passed'] == 2

    def test_fail_on_any_failure(self):
        run = {'runId': 'r1', 'status': 'RUNNING'}
        project_runs = [
            {'projectId': 'p1', 'status': 'PASS', 'coverage': 95.0},
            {'projectId': 'p2', 'status': 'FAIL', 'coverage': 60.0},
        ]
        with patch('handler.get_test_run', return_value=run), \
             patch('handler.list_project_runs', return_value=project_runs), \
             patch('handler.update_item'):
            from handler import handler
            result = handler({'runId': 'r1'}, None)

        assert result['status'] == 'PARTIAL'
        assert result['summary']['failed'] == 1

    def test_fail_on_setup_failure(self):
        run = {'runId': 'r1', 'status': 'RUNNING'}
        project_runs = [
            {'projectId': 'p1', 'status': 'PASS', 'coverage': 95.0},
            {'projectId': 'p2', 'status': 'SETUP_FAILURE'},
        ]
        with patch('handler.get_test_run', return_value=run), \
             patch('handler.list_project_runs', return_value=project_runs), \
             patch('handler.update_item'):
            from handler import handler
            result = handler({'runId': 'r1'}, None)

        assert result['status'] == 'PARTIAL'
        assert result['summary']['setupFailures'] == 1

    def test_average_coverage_skips_missing(self):
        run = {'runId': 'r1', 'status': 'RUNNING'}
        project_runs = [
            {'projectId': 'p1', 'status': 'PASS', 'coverage': 90.0},
            {'projectId': 'p2', 'status': 'PASS', 'coverage': 80.0},
            {'projectId': 'p3', 'status': 'PASS'},  # no coverage
        ]
        captured = {}
        with patch('handler.get_test_run', return_value=run), \
             patch('handler.list_project_runs', return_value=project_runs), \
             patch('handler.update_item', side_effect=lambda t, k, u: captured.update(u)):
            from handler import handler
            handler({'runId': 'r1'}, None)

        assert captured['avgCoverage'] == 85.0


# ── Contract: consistent error responses ─────────────────────────────────────

class TestErrorResponseContract:

    def test_parse_missing_fields(self):
        handler_dir = os.path.abspath(os.path.join(_BASE, '..', 'parse_test_results'))
        sys.path.insert(0, handler_dir)
        try:
            from handler import handler
            result = handler({}, None)
            assert result['statusCode'] == 400
            assert 'error' in result
        finally:
            sys.path.remove(handler_dir)
            for m in ('handler', 'config', 'db'):
                sys.modules.pop(m, None)

    def test_write_missing_fields(self):
        handler_dir = os.path.abspath(os.path.join(_BASE, '..', 'write_project_results'))
        sys.path.insert(0, handler_dir)
        try:
            from handler import handler
            result = handler({}, None)
            assert result['statusCode'] == 400
            assert 'error' in result
        finally:
            sys.path.remove(handler_dir)
            for m in ('handler', 'config', 'db'):
                sys.modules.pop(m, None)

    def test_aggregate_missing_fields(self):
        handler_dir = os.path.abspath(os.path.join(_BASE, '..', 'aggregate_results'))
        sys.path.insert(0, handler_dir)
        try:
            from handler import handler
            result = handler({}, None)
            assert result['statusCode'] == 400
            assert 'error' in result
        finally:
            sys.path.remove(handler_dir)
            for m in ('handler', 'config', 'db'):
                sys.modules.pop(m, None)

    def test_write_unknown_project_returns_404(self):
        handler_dir = os.path.abspath(os.path.join(_BASE, '..', 'write_project_results'))
        sys.path.insert(0, handler_dir)
        try:
            with patch('handler.get_project', return_value=None):
                from handler import handler
                result = handler({'projectId': 'nope', 'runId': 'r1'}, None)
            assert result['statusCode'] == 404
        finally:
            sys.path.remove(handler_dir)
            for m in ('handler', 'config', 'db'):
                sys.modules.pop(m, None)

    def test_aggregate_unknown_run_returns_404(self):
        handler_dir = os.path.abspath(os.path.join(_BASE, '..', 'aggregate_results'))
        sys.path.insert(0, handler_dir)
        try:
            with patch('handler.get_test_run', return_value=None):
                from handler import handler
                result = handler({'runId': 'nope'}, None)
            assert result['statusCode'] == 404
        finally:
            sys.path.remove(handler_dir)
            for m in ('handler', 'config', 'db'):
                sys.modules.pop(m, None)
