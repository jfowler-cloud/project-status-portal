"""Lambda: trigger CodeBuild to deploy pipeline stacks to prod account."""
import json
import os
import boto3
from aws_lambda_powertools import Logger, Tracer
from config import app_config
from db import get_table

logger = Logger()
tracer = Tracer()

CODEBUILD_PROJECT = os.environ.get('DEPLOY_PIPELINES_PROJECT', 'PSP-DeployPipelines')
CONFIG_KEY = {'configId': 'global'}


@tracer.capture_lambda_handler
def handler(event: dict, context) -> dict:
    """Read codecommit.pipelines from DynamoDB config, start CodeBuild to deploy.

    If event.pipelines is provided, only deploy those (selective deploy).
    Otherwise deploy all pipelines from the config.
    """
    table = get_table(app_config.psp_config_table)
    config_item = table.get_item(Key=CONFIG_KEY).get('Item')
    if not config_item:
        return {'statusCode': 404, 'error': 'Config not initialised'}

    all_pipelines = (config_item.get('codecommit') or {}).get('pipelines') or []
    if not all_pipelines:
        return {'statusCode': 400, 'error': 'No pipelines configured in codecommit.pipelines'}

    # If caller specified a subset, filter to only those
    selected = event.get('pipelines')
    if selected:
        selected_ids = {p['projectId'] for p in selected}
        pipelines = [p for p in all_pipelines if p['projectId'] in selected_ids]
        if not pipelines:
            return {'statusCode': 400, 'error': 'None of the selected pipelines found in config'}
    else:
        pipelines = all_pipelines

    # Start CodeBuild with pipeline config as env var
    cb = boto3.client('codebuild')
    response = cb.start_build(
        projectName=CODEBUILD_PROJECT,
        environmentVariablesOverride=[
            {
                'name': 'PIPELINE_CONFIG',
                'value': json.dumps({'codecommit': {'pipelines': pipelines}}),
                'type': 'PLAINTEXT',
            },
        ],
    )

    build_id = response['build']['id']
    logger.info('Started pipeline deploy', extra={'buildId': build_id})
    return {'statusCode': 200, 'buildId': build_id}
