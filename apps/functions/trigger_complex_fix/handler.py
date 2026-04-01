"""Lambda: admin-triggered complex fix for a specific finding."""
import time
import uuid

from aws_lambda_powertools import Logger, Tracer, Metrics
from aws_lambda_powertools.metrics import MetricUnit

from config import app_config
from db import get_table, put_item

import boto3
from botocore.exceptions import ClientError

logger = Logger()
tracer = Tracer()
metrics = Metrics()

codebuild = boto3.client('codebuild', region_name=app_config.aws_region)

def _has_running_complex_fix(project_id: str) -> bool:
    """Check if there's already a running complex fix for this project."""
    try:
        table = get_table(app_config.psp_complex_fix_runs_table)
        resp = table.query(
            IndexName='ProjectStatusIndex',
            KeyConditionExpression='projectId = :pid AND #st = :status',
            ExpressionAttributeNames={'#st': 'status'},
            ExpressionAttributeValues={':pid': project_id, ':status': 'IN_PROGRESS'},
        )
        return len(resp.get('Items', [])) > 0
    except ClientError:
        logger.exception('Failed to check running complex fixes')
        return False  # Allow fix to proceed on check failure

@tracer.capture_lambda_handler
@metrics.log_metrics
def handler(event: dict, context) -> dict:
    """
    Admin-triggered. Expects:
      { "projectId": "...", "runId": "...", "findingId": "..." }
    """
    project_id = event.get('projectId')
    run_id = event.get('runId')
    finding_id = event.get('findingId')

    if not all([project_id, run_id, finding_id]):
        return {'statusCode': 400, 'error': 'projectId, runId, and findingId are required'}

    if _has_running_complex_fix(project_id):
        return {'statusCode': 409, 'error': 'Complex fix already running for this project'}

    fix_run_id = str(uuid.uuid4())

    # Start CodeBuild
    try:
        resp = codebuild.start_build(
            projectName=app_config.complex_fix_agent_project,
            environmentVariablesOverride=[
                {'name': 'PROJECT_ID', 'value': project_id, 'type': 'PLAINTEXT'},
                {'name': 'RUN_ID', 'value': run_id, 'type': 'PLAINTEXT'},
                {'name': 'FINDING_ID', 'value': finding_id, 'type': 'PLAINTEXT'},
                {'name': 'FIX_RUN_ID', 'value': fix_run_id, 'type': 'PLAINTEXT'},
            ],
        )
    except ClientError:
        logger.exception('Failed to start CodeBuild')
        return {'statusCode': 500, 'error': 'Failed to start complex fix build'}

    build_id = resp['build']['id']

    try:
        put_item(app_config.psp_complex_fix_runs_table, {
            'fixRunId': fix_run_id,
            'projectId': project_id,
            'runId': run_id,
            'findingId': finding_id,
            'status': 'QUEUED',
            'buildId': build_id,
            'agentType': 'complex',
            'startedAt': int(time.time()),
        })
    except ClientError:
        logger.exception('Failed to write complex fix run record')
        return {'statusCode': 500, 'error': 'Build started but failed to write tracking record', 'buildId': build_id}

    metrics.add_metric(name='ComplexFixTriggered', unit=MetricUnit.Count, value=1)
    logger.info('Complex fix triggered', extra={'fixRunId': fix_run_id, 'buildId': build_id})

    return {'statusCode': 200, 'fixRunId': fix_run_id, 'buildId': build_id}
