"""Lambda: send Slack Block Kit notification for run results."""
import json
import urllib.request

from aws_lambda_powertools import Logger, Tracer, Metrics
from aws_lambda_powertools.metrics import MetricUnit

from config import app_config

import boto3

logger = Logger()
tracer = Tracer()
metrics = Metrics()

ssm = boto3.client('ssm', region_name=app_config.aws_region)
_webhook_cache: dict[str, str] = {}

def _get_webhook_url() -> str:
    key = app_config.slack_webhook_parameter_name
    if key not in _webhook_cache:
        resp = ssm.get_parameter(Name=key, WithDecryption=True)
        _webhook_cache[key] = resp['Parameter']['Value']
    return _webhook_cache[key]

def _build_blocks(run_id: str, status: str, summary: dict, avg_coverage: float | None) -> list:
    emoji = '✅' if status == 'PASS' else '❌'
    coverage_text = f'{avg_coverage:.1f}%' if avg_coverage is not None else 'N/A'
    return [
        {
            'type': 'header',
            'text': {'type': 'plain_text', 'text': f'{emoji} PSP Run {status}'},
        },
        {
            'type': 'section',
            'fields': [
                {'type': 'mrkdwn', 'text': f'*Run ID:*\n`{run_id[:8]}...`'},
                {'type': 'mrkdwn', 'text': f'*Coverage:*\n{coverage_text}'},
                {'type': 'mrkdwn', 'text': f'*Passed:*\n{summary.get("passed", 0)}/{summary.get("total", 0)}'},
                {'type': 'mrkdwn', 'text': f'*Failed:*\n{summary.get("failed", 0)}'},
            ],
        },
    ]

@tracer.capture_lambda_handler
@metrics.log_metrics
def handler(event: dict, context) -> dict:
    """
    event: { "runId": "...", "status": "PASS"|"FAIL", "summary": {...}, "avgCoverage": 87.5 }
    """
    run_id = event.get('runId', 'unknown')
    status = event.get('status', 'UNKNOWN')
    summary = event.get('summary', {})
    avg_coverage = event.get('avgCoverage')

    try:
        webhook_url = _get_webhook_url()
        blocks = _build_blocks(run_id, status, summary, avg_coverage)
        payload = json.dumps({'blocks': blocks}).encode()
        req = urllib.request.Request(
            webhook_url,
            data=payload,
            method='POST',
            headers={'Content-Type': 'application/json'},
        )
        with urllib.request.urlopen(req) as resp:
            resp_body = resp.read().decode()

        metrics.add_metric(name='SlackNotificationsSent', unit=MetricUnit.Count, value=1)
        logger.info('Slack notification sent', extra={'runId': run_id, 'status': status})
        return {'statusCode': 200, 'response': resp_body}

    except Exception as e:  # Catch-all: SSM, HTTP, and JSON errors must all return a proper response
        logger.exception('Failed to send Slack notification')
        return {'statusCode': 500, 'error': str(e)}
