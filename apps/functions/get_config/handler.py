"""Lambda: get portal runtime configuration from DynamoDB."""
from aws_lambda_powertools import Logger, Tracer
from config import app_config
from db import get_table

logger = Logger()
tracer = Tracer()

CONFIG_KEY = {'configId': 'global'}


@tracer.capture_lambda_handler
def handler(event: dict, context) -> dict:
    table = get_table(app_config.psp_config_table)
    item = table.get_item(Key=CONFIG_KEY).get('Item')
    if not item:
        return {'statusCode': 404, 'error': 'Config not found'}
    return {'statusCode': 200, 'config': item}
