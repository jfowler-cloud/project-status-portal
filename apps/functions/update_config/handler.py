"""Lambda: update portal runtime configuration in DynamoDB."""
from aws_lambda_powertools import Logger, Tracer
from config import app_config
from db import get_table, update_item

logger = Logger()
tracer = Tracer()

CONFIG_KEY = {'configId': 'global'}

ALLOWED_KEYS = {
    'schedules', 'slack', 'github', 'findings', 'projects', 'codecommit',
}


@tracer.capture_lambda_handler
def handler(event: dict, context) -> dict:
    updates = event.get('updates')
    if not updates or not isinstance(updates, dict):
        return {'statusCode': 400, 'error': 'updates object is required'}

    # Only allow known top-level keys
    invalid = set(updates.keys()) - ALLOWED_KEYS
    if invalid:
        return {'statusCode': 400, 'error': f'Unknown config keys: {invalid}'}

    # Ensure the item exists first
    table = get_table(app_config.psp_config_table)
    existing = table.get_item(Key=CONFIG_KEY).get('Item')
    if not existing:
        return {'statusCode': 404, 'error': 'Config not initialised — run seed first'}

    updated = update_item(app_config.psp_config_table, CONFIG_KEY, updates)
    logger.info('Config updated', extra={'keys': list(updates.keys())})
    return {'statusCode': 200, 'config': updated}
