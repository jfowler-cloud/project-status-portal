"""Lambda: CDK custom resource to seed PSP-Projects from config.json."""
import json
import time
from pathlib import Path

from aws_lambda_powertools import Logger, Tracer

from config import app_config
from db import get_table

import urllib.request

logger = Logger()
tracer = Tracer()

_CONFIG_PATH = Path(__file__).parent / 'config.json'


def _send_cfn_response(event: dict, context, status: str, data: dict = {}) -> None:
    """Send response to CloudFormation custom resource callback URL."""
    body = json.dumps({
        'Status': status,
        'Reason': data.get('error', 'See CloudWatch logs'),
        'PhysicalResourceId': event.get('PhysicalResourceId', 'seed-projects'),
        'StackId': event['StackId'],
        'RequestId': event['RequestId'],
        'LogicalResourceId': event['LogicalResourceId'],
        'Data': data,
    }).encode()
    req = urllib.request.Request(
        event['ResponseURL'],
        data=body,
        method='PUT',
        headers={'Content-Type': ''},
    )
    with urllib.request.urlopen(req):
        pass


@tracer.capture_lambda_handler
def handler(event: dict, context) -> None:
    """Seed handler — works as CFN custom resource or direct invocation."""
    request_type = event.get('RequestType', 'Create')

    if request_type == 'Delete':
        if 'ResponseURL' in event:
            _send_cfn_response(event, context, 'SUCCESS')
        return

    try:
        config = json.loads(_CONFIG_PATH.read_text())
        table = get_table(app_config.psp_projects_table)

        seeded = 0
        for project in config.get('projects', []):
            table.put_item(Item={
                'projectId': project['id'],
                'name': project['name'],
                'githubRepo': project.get('githubRepo', ''),
                'sourceType': project.get('sourceType', 'github'),
                'codecommitRepo': project.get('codecommitRepo', ''),
                'codecommitRegion': project.get('codecommitRegion', 'us-east-1'),
                'branch': project.get('branch', 'main'),
                'priority': project.get('priority', 'medium'),
                'highlyUtilized': project.get('highlyUtilized', False),
                'testCommands': project.get('testCommands', {}),
                'coverageDropThresholdPercent': project.get('coverageDropThresholdPercent', 5),
                'disabled': False,
                'consecutiveSetupFailures': 0,
                'createdAt': int(time.time()),
            })
            seeded += 1

        # Seed runtime config (only if not already present — don't overwrite admin changes)
        config_table = get_table(app_config.psp_config_table)
        existing_config = config_table.get_item(Key={'configId': 'global'}).get('Item')
        if not existing_config:
            config_table.put_item(Item={
                'configId': 'global',
                'schedules': config.get('schedules', {}),
                'slack': config.get('slack', {}),
                'github': config.get('github', {}),
                'findings': config.get('findings', {}),
                'createdAt': int(time.time()),
            })
            logger.info('Runtime config seeded')

        logger.info('Projects seeded', extra={'count': seeded})
        if 'ResponseURL' in event:
            _send_cfn_response(event, context, 'SUCCESS', {'seeded': seeded})
        return {'seeded': seeded}

    except Exception as e:  # Catch-all: must send CFN response on any failure to avoid stack hang
        logger.exception('Failed to seed projects')
        if 'ResponseURL' in event:
            _send_cfn_response(event, context, 'FAILED', {'error': str(e)})
        raise
