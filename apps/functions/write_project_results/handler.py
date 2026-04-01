"""Lambda: update PSP-Projects with latest run results."""
import time
from decimal import Decimal

from aws_lambda_powertools import Logger, Tracer, Metrics
from aws_lambda_powertools.metrics import MetricUnit
from botocore.exceptions import ClientError

from config import app_config
from db import get_project, put_item, update_item

logger = Logger()
tracer = Tracer()
metrics = Metrics()

@tracer.capture_lambda_handler
@metrics.log_metrics
def handler(event: dict, context) -> dict:
    """
    event: {
      "projectId": "...", "runId": "...",
      "status": "PASS"|"FAIL"|"SETUP_FAILURE",
      "overallCoverage": 87.5, "findingsCount": 2
    }
    """
    project_id = event.get('projectId')
    run_id = event.get('runId')
    status = event.get('status', 'FAIL')
    overall_coverage = event.get('overallCoverage')
    if not project_id or not run_id:
        return {'statusCode': 400, 'error': 'projectId and runId are required'}

    try:
        project = get_project(project_id)
    except ClientError:
        logger.exception('Failed to read project', extra={'projectId': project_id})
        return {'statusCode': 500, 'error': f'Failed to read project {project_id}'}

    if not project:
        return {'statusCode': 404, 'error': f'Project {project_id} not found'}

    now = int(time.time())
    findings_count = event.get('findingsCount', 0)

    # Write per-project run record to PSP-ProjectRuns
    project_run = {
        'runId': run_id,
        'projectId': project_id,
        'status': status,
        'completedAt': now,
        'findingsCount': findings_count,
    }
    if overall_coverage is not None:
        project_run['coverage'] = Decimal(str(overall_coverage))
    try:
        put_item(app_config.psp_project_runs_table, project_run)
    except ClientError:
        logger.exception('Failed to write project run', extra={'projectId': project_id, 'runId': run_id})

    updates: dict = {
        'lastRunId': run_id,
        'lastRunStatus': status,
        'lastRunAt': now,
    }

    if overall_coverage is not None:
        updates['lastCoverage'] = Decimal(str(overall_coverage))

    # Track consecutive setup failures for auto-disable
    if status == 'SETUP_FAILURE':
        consecutive = project.get('consecutiveSetupFailures', 0) + 1
        updates['consecutiveSetupFailures'] = consecutive
        if consecutive >= app_config.max_consecutive_setup_failures:
            updates['disabled'] = True
            logger.warning('Auto-disabling project due to consecutive setup failures',
                           extra={'projectId': project_id, 'consecutive': consecutive})
    else:
        updates['consecutiveSetupFailures'] = 0

    try:
        update_item(app_config.psp_projects_table, {'projectId': project_id}, updates)
    except ClientError:
        logger.exception('Failed to update project', extra={'projectId': project_id})
        return {'statusCode': 500, 'error': f'Failed to update project {project_id}'}

    metrics.add_metric(name='ProjectResultsWritten', unit=MetricUnit.Count, value=1)
    logger.info('Project results written', extra={'projectId': project_id, 'status': status})

    return {'statusCode': 200, 'projectId': project_id, 'status': status}
