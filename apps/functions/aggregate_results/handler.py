"""Lambda: aggregate project run results into the top-level TestRun record."""
import time
from decimal import Decimal

from aws_lambda_powertools import Logger, Tracer, Metrics
from aws_lambda_powertools.metrics import MetricUnit

from botocore.exceptions import ClientError

from config import app_config
from db import get_test_run, list_project_runs, update_item

logger = Logger()
tracer = Tracer()
metrics = Metrics()

@tracer.capture_lambda_handler
@metrics.log_metrics
def handler(event: dict, context) -> dict:
    """
    Called at the end of the Step Functions workflow.
    event: { "runId": "..." }
    """
    run_id = event.get('runId')
    if not run_id:
        return {'statusCode': 400, 'error': 'runId is required'}

    try:
        run = get_test_run(run_id)
    except ClientError:
        logger.exception('Failed to read test run', extra={'runId': run_id})
        return {'statusCode': 500, 'error': f'Failed to read run {run_id}'}

    if not run:
        return {'statusCode': 404, 'error': f'Run {run_id} not found'}

    try:
        project_runs = list_project_runs(run_id)
    except ClientError:
        logger.exception('Failed to list project runs', extra={'runId': run_id})
        return {'statusCode': 500, 'error': f'Failed to list project runs for {run_id}'}

    total = len(project_runs)
    passed = sum(1 for r in project_runs if r.get('status') in ('PASSED', 'PASS'))
    failed = sum(1 for r in project_runs if r.get('status') in ('FAILED', 'FAIL'))
    setup_failures = sum(1 for r in project_runs if r.get('status') == 'SETUP_FAILURE')
    no_results = sum(1 for r in project_runs if r.get('status') == 'NO_RESULTS')

    overall_status = 'COMPLETED' if failed == 0 and setup_failures == 0 else 'PARTIAL'

    coverages = [r['coverage'] for r in project_runs if r.get('coverage') is not None]
    avg_coverage = sum(coverages) / len(coverages) if coverages else None

    updates = {
        'status': overall_status,
        'completedAt': int(time.time()),
        'summary': {
            'total': total,
            'passed': passed,
            'failed': failed,
            'setupFailures': setup_failures,
            'noResults': no_results,
        },
    }
    if avg_coverage is not None:
        updates['avgCoverage'] = Decimal(str(avg_coverage))

    try:
        update_item(app_config.psp_test_runs_table, {'runId': run_id}, updates)
    except ClientError:
        logger.exception('Failed to update test run', extra={'runId': run_id})
        return {'statusCode': 500, 'error': f'Failed to update run {run_id}'}

    metrics.add_metric(name='RunsAggregated', unit=MetricUnit.Count, value=1)
    logger.info('Run aggregated', extra={'runId': run_id, 'status': overall_status})

    return {
        'statusCode': 200,
        'runId': run_id,
        'status': overall_status,
        'summary': updates['summary'],
    }
