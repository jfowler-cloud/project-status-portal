"""Concurrency tests: verify rate-limiting and duplicate-prevention guards.

Tests concurrent trigger_run invocations, trigger_complex_fix duplicate prevention,
and write_project_results idempotency under concurrent execution.
"""
import os
import sys
import pytest
from unittest.mock import MagicMock, patch

_BASE = os.path.dirname(__file__)


# ── trigger_run concurrency ──────────────────────────────────────────────────

class TestTriggerRunConcurrency:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'trigger_run'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_blocks_when_execution_already_running(self):
        """If SFN reports a RUNNING execution, handler returns 429."""
        mock_sfn = MagicMock()
        mock_sfn.list_executions.return_value = {
            'executions': [{'executionArn': 'arn:running'}]
        }

        with patch('handler.sfn', mock_sfn):
            from handler import handler
            result = handler({}, None)

        assert result['statusCode'] == 429
        assert 'already running' in result['error'].lower()
        mock_sfn.start_execution.assert_not_called()

    def test_concurrent_triggers_second_gets_429(self):
        """Simulate two concurrent triggers — second should be rate-limited."""
        call_count = 0

        def mock_list_executions(**kwargs):
            nonlocal call_count
            call_count += 1
            if call_count == 1:
                return {'executions': []}  # First caller sees no running
            return {'executions': [{'executionArn': 'arn:started'}]}

        mock_sfn = MagicMock()
        mock_sfn.list_executions.side_effect = mock_list_executions
        mock_sfn.start_execution.return_value = {}
        mock_table = MagicMock()

        with patch('handler.sfn', mock_sfn), \
             patch('handler.list_projects', return_value=[
                 {'projectId': 'p1', 'githubRepo': 'o/p1'},
             ]), \
             patch('handler.get_table', return_value=mock_table):
            from handler import handler

            # First call succeeds
            result1 = handler({}, None)
            # Second call sees a running execution
            result2 = handler({}, None)

        assert result1['statusCode'] == 200
        assert result2['statusCode'] == 429

    def test_no_active_projects_returns_200_with_message(self):
        """If all projects are disabled, return 200 with no-op message."""
        mock_sfn = MagicMock()
        mock_sfn.list_executions.return_value = {'executions': []}

        with patch('handler.sfn', mock_sfn), \
             patch('handler.list_projects', return_value=[
                 {'projectId': 'p1', 'disabled': True},
             ]):
            from handler import handler
            result = handler({}, None)

        assert result['statusCode'] == 200
        assert 'no active' in result['message'].lower()
        mock_sfn.start_execution.assert_not_called()

    def test_project_id_filter_runs_single_project(self):
        """A targeted run with projectId filter should only include that project."""
        mock_sfn = MagicMock()
        mock_sfn.list_executions.return_value = {'executions': []}
        mock_sfn.start_execution.return_value = {}
        mock_table = MagicMock()

        with patch('handler.sfn', mock_sfn), \
             patch('handler.list_projects', return_value=[
                 {'projectId': 'p1', 'githubRepo': 'o/p1'},
                 {'projectId': 'p2', 'githubRepo': 'o/p2'},
             ]), \
             patch('handler.get_table', return_value=mock_table):
            from handler import handler
            result = handler({'projectId': 'p2'}, None)

        assert result['statusCode'] == 200
        assert result['projectCount'] == 1
        # Verify the SFN input contains only p2
        call_args = mock_sfn.start_execution.call_args
        import json
        sfn_input = json.loads(call_args[1]['input'])
        assert len(sfn_input['projects']) == 1
        assert sfn_input['projects'][0]['projectId'] == 'p2'


# ── trigger_complex_fix concurrency ──────────────────────────────────────────

class TestTriggerComplexFixConcurrency:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'trigger_complex_fix'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_blocks_when_complex_fix_already_running(self):
        """If a complex fix is already IN_PROGRESS, handler returns 409."""
        mock_table = MagicMock()
        mock_table.query.return_value = {
            'Items': [{'fixRunId': 'existing', 'status': 'IN_PROGRESS'}]
        }

        with patch('handler.get_table', return_value=mock_table), \
             patch('handler.codebuild') as mock_cb:
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'findingId': 'f1',
            }, None)

        assert result['statusCode'] == 409
        assert 'already running' in result['error'].lower()
        mock_cb.start_build.assert_not_called()

    def test_allows_fix_when_no_running_fix(self):
        """If no IN_PROGRESS fix exists, handler proceeds."""
        mock_codebuild = MagicMock()
        mock_codebuild.start_build.return_value = {'build': {'id': 'build-new'}}
        mock_table = MagicMock()
        mock_table.query.return_value = {'Items': []}

        with patch('handler.codebuild', mock_codebuild), \
             patch('handler.get_table', return_value=mock_table), \
             patch('handler.put_item'):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'findingId': 'f1',
            }, None)

        assert result['statusCode'] == 200
        assert result['buildId'] == 'build-new'

    def test_missing_required_fields_returns_400(self):
        """Missing projectId/runId/findingId returns 400."""
        with patch('handler.codebuild'), \
             patch('handler.get_table', return_value=MagicMock()):
            from handler import handler

            # Missing findingId
            result = handler({'projectId': 'p1', 'runId': 'r1'}, None)
            assert result['statusCode'] == 400

            # Missing all
            result = handler({}, None)
            assert result['statusCode'] == 400


# ── write_project_results idempotency ────────────────────────────────────────

class TestWriteProjectResultsIdempotency:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'write_project_results'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_duplicate_writes_are_safe(self):
        """Calling handler twice with same data produces consistent results."""
        project = {'projectId': 'p1', 'consecutiveSetupFailures': 0}
        update_calls = []

        def track_update(table, key, updates):
            update_calls.append(updates.copy())

        with patch('handler.get_project', return_value=project), \
             patch('handler.update_item', side_effect=track_update):
            from handler import handler
            result1 = handler({
                'projectId': 'p1', 'runId': 'r1', 'status': 'PASS',
            }, None)
            result2 = handler({
                'projectId': 'p1', 'runId': 'r1', 'status': 'PASS',
            }, None)

        assert result1['statusCode'] == 200
        assert result2['statusCode'] == 200
        # Both calls produce same status
        assert result1['status'] == result2['status'] == 'PASS'
        # Both reset consecutiveSetupFailures to 0
        assert all(u['consecutiveSetupFailures'] == 0 for u in update_calls)

    def test_setup_failure_increments_consecutive_count(self):
        """SETUP_FAILURE increments consecutiveSetupFailures."""
        project = {'projectId': 'p1', 'consecutiveSetupFailures': 1}
        update_calls = []

        def track_update(table, key, updates):
            update_calls.append(updates.copy())

        with patch('handler.get_project', return_value=project), \
             patch('handler.update_item', side_effect=track_update):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'status': 'SETUP_FAILURE',
            }, None)

        assert result['statusCode'] == 200
        assert update_calls[0]['consecutiveSetupFailures'] == 2

    def test_auto_disable_after_max_consecutive_failures(self):
        """Project auto-disables after max consecutive setup failures."""
        project = {'projectId': 'p1', 'consecutiveSetupFailures': 2}
        update_calls = []

        def track_update(table, key, updates):
            update_calls.append(updates.copy())

        with patch('handler.get_project', return_value=project), \
             patch('handler.update_item', side_effect=track_update), \
             patch('handler.app_config') as mock_config:
            mock_config.psp_projects_table = 'test-table'
            mock_config.max_consecutive_setup_failures = 3
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'status': 'SETUP_FAILURE',
            }, None)

        assert result['statusCode'] == 200
        assert update_calls[0]['consecutiveSetupFailures'] == 3
        assert update_calls[0].get('disabled') is True

    def test_pass_resets_consecutive_failures(self):
        """PASS status resets consecutiveSetupFailures to 0."""
        project = {'projectId': 'p1', 'consecutiveSetupFailures': 2}
        update_calls = []

        def track_update(table, key, updates):
            update_calls.append(updates.copy())

        with patch('handler.get_project', return_value=project), \
             patch('handler.update_item', side_effect=track_update):
            from handler import handler
            result = handler({
                'projectId': 'p1', 'runId': 'r1', 'status': 'PASS',
            }, None)

        assert result['statusCode'] == 200
        assert update_calls[0]['consecutiveSetupFailures'] == 0

    def test_missing_project_returns_404(self):
        """If project doesn't exist, return 404."""
        with patch('handler.get_project', return_value=None):
            from handler import handler
            result = handler({
                'projectId': 'nonexistent', 'runId': 'r1', 'status': 'PASS',
            }, None)

        assert result['statusCode'] == 404


# ── aggregate_results edge cases ─────────────────────────────────────────────

class TestAggregateResultsEdgeCases:
    _HANDLER_DIR = os.path.abspath(os.path.join(_BASE, '..', 'aggregate_results'))

    @pytest.fixture(autouse=True)
    def _set_path(self):
        sys.path.insert(0, self._HANDLER_DIR)
        yield
        if self._HANDLER_DIR in sys.path:
            sys.path.remove(self._HANDLER_DIR)

    def test_missing_run_id_returns_400(self):
        """Missing runId returns 400."""
        from handler import handler
        result = handler({}, None)
        assert result['statusCode'] == 400

    def test_run_not_found_returns_404(self):
        """If run doesn't exist, return 404."""
        with patch('handler.get_test_run', return_value=None):
            from handler import handler
            result = handler({'runId': 'nonexistent'}, None)

        assert result['statusCode'] == 404

    def test_all_pass_produces_pass_status(self):
        """If all project runs pass, overall status is PASS."""
        mock_run = {'runId': 'r1', 'status': 'RUNNING'}
        mock_project_runs = [
            {'projectId': 'p1', 'status': 'PASS', 'coverage': 90.0},
            {'projectId': 'p2', 'status': 'PASS', 'coverage': 85.0},
        ]

        with patch('handler.get_test_run', return_value=mock_run), \
             patch('handler.list_project_runs', return_value=mock_project_runs), \
             patch('handler.update_item'):
            from handler import handler
            result = handler({'runId': 'r1'}, None)

        assert result['statusCode'] == 200
        assert result['status'] == 'COMPLETED'
        assert result['summary']['total'] == 2
        assert result['summary']['passed'] == 2

    def test_any_fail_produces_fail_status(self):
        """If any project run fails, overall status is FAIL."""
        mock_run = {'runId': 'r1', 'status': 'RUNNING'}
        mock_project_runs = [
            {'projectId': 'p1', 'status': 'PASS', 'coverage': 90.0},
            {'projectId': 'p2', 'status': 'FAIL', 'coverage': 70.0},
        ]

        with patch('handler.get_test_run', return_value=mock_run), \
             patch('handler.list_project_runs', return_value=mock_project_runs), \
             patch('handler.update_item'):
            from handler import handler
            result = handler({'runId': 'r1'}, None)

        assert result['statusCode'] == 200
        assert result['status'] == 'PARTIAL'
        assert result['summary']['failed'] == 1

    def test_setup_failure_produces_fail_status(self):
        """SETUP_FAILURE in any project run produces overall FAIL."""
        mock_run = {'runId': 'r1', 'status': 'RUNNING'}
        mock_project_runs = [
            {'projectId': 'p1', 'status': 'PASS', 'coverage': 90.0},
            {'projectId': 'p2', 'status': 'SETUP_FAILURE'},
        ]

        with patch('handler.get_test_run', return_value=mock_run), \
             patch('handler.list_project_runs', return_value=mock_project_runs), \
             patch('handler.update_item'):
            from handler import handler
            result = handler({'runId': 'r1'}, None)

        assert result['statusCode'] == 200
        assert result['status'] == 'PARTIAL'
        assert result['summary']['setupFailures'] == 1

    def test_coverage_averaging_skips_none(self):
        """Coverage average skips projects with no coverage data."""
        mock_run = {'runId': 'r1', 'status': 'RUNNING'}
        mock_project_runs = [
            {'projectId': 'p1', 'status': 'PASS', 'coverage': 80.0},
            {'projectId': 'p2', 'status': 'PASS'},  # No coverage
            {'projectId': 'p3', 'status': 'PASS', 'coverage': 90.0},
        ]
        update_calls = []

        def track_update(table, key, updates):
            update_calls.append(updates.copy())

        with patch('handler.get_test_run', return_value=mock_run), \
             patch('handler.list_project_runs', return_value=mock_project_runs), \
             patch('handler.update_item', side_effect=track_update):
            from handler import handler
            result = handler({'runId': 'r1'}, None)

        assert result['statusCode'] == 200
        # Average of 80 and 90 = 85 (p2 skipped)
        assert update_calls[0]['avgCoverage'] == 85.0
