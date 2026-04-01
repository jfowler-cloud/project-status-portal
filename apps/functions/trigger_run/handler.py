"""Lambda: trigger a new test run for all projects."""
import json
import time
import uuid

from aws_lambda_powertools import Logger, Tracer, Metrics
from aws_lambda_powertools.metrics import MetricUnit

from config import app_config
from db import list_projects, get_table

import boto3
from botocore.exceptions import ClientError

logger = Logger()
tracer = Tracer()
metrics = Metrics()

sfn = boto3.client('stepfunctions', region_name=app_config.aws_region)

def _has_running_run() -> bool:
    """Check if there's already an active execution of the workflow."""
    try:
        resp = sfn.list_executions(
            stateMachineArn=app_config.workflow_arn,
            statusFilter='RUNNING',
            maxResults=1,
        )
        return len(resp.get('executions', [])) > 0
    except ClientError:
        logger.exception('Failed to check running executions')
        return False  # Allow run to proceed on check failure

@tracer.capture_lambda_handler
@metrics.log_metrics
def handler(event: dict, context) -> dict:
    """
    Triggered by EventBridge schedule or manual invocation.
    Starts the Step Functions fan-out workflow.
    """
    # Rate limit: don't start if already running
    if _has_running_run():
        logger.info('Workflow already running, skipping')
        return {'statusCode': 429, 'error': 'Workflow already running'}

    run_id = str(uuid.uuid4())
    triggered_by = event.get('triggeredBy', 'schedule')

    projects = list_projects()
    active_projects = [p for p in projects if not p.get('disabled', False)]

    # Optional: filter to a single project for targeted runs
    project_id_filter = event.get('projectId')
    if project_id_filter:
        active_projects = [p for p in active_projects if p['projectId'] == project_id_filter]

    if not active_projects:
        return {'statusCode': 200, 'message': 'No active projects', 'runId': run_id}

    # Write the top-level TestRun record
    try:
        runs_table = get_table(app_config.psp_test_runs_table)
        runs_table.put_item(Item={
            'runId': run_id,
            'status': 'RUNNING',
            'triggeredBy': triggered_by,
            'projectCount': len(active_projects),
            'createdAt': int(time.time()),
        })
    except ClientError:
        logger.exception('Failed to write TestRun record')
        return {'statusCode': 500, 'error': 'Failed to create run record'}

    # Start Step Functions execution
    try:
        sfn.start_execution(
            stateMachineArn=app_config.workflow_arn,
            name=run_id,
            input=json.dumps({
                'runId': run_id,
                'projects': [{
                    'projectId': p['projectId'],
                    'githubRepo': p.get('githubRepo', ''),
                    'branch': p.get('branch', 'main'),
                    'sourceType': p.get('sourceType', 'github'),
                    'codecommitRepo': p.get('codecommitRepo', ''),
                    'codecommitRegion': p.get('codecommitRegion', app_config.aws_region),
                } for p in active_projects],
                'triggeredBy': triggered_by,
            }),
        )
    except ClientError:
        logger.exception('Failed to start Step Functions execution')
        return {'statusCode': 500, 'error': 'Failed to start workflow'}

    metrics.add_metric(name='RunsTriggered', unit=MetricUnit.Count, value=1)
    logger.info('Run triggered', extra={'runId': run_id, 'projectCount': len(active_projects)})

    return {'statusCode': 200, 'runId': run_id, 'projectCount': len(active_projects)}
