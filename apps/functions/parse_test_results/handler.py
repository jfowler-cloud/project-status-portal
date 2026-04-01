"""Lambda: parse test artifacts from S3 and write findings."""
import json
import time
import uuid

from aws_lambda_powertools import Logger, Tracer, Metrics
from aws_lambda_powertools.metrics import MetricUnit

from config import app_config
from db import put_item

import boto3
from botocore.exceptions import ClientError

logger = Logger()
tracer = Tracer()
metrics = Metrics()

s3 = boto3.client('s3', region_name=app_config.aws_region)

def _read_s3_json(key: str) -> dict | None:
    try:
        resp = s3.get_object(Bucket=app_config.artifacts_bucket, Key=key)
        return json.loads(resp['Body'].read().decode())
    except (ClientError, json.JSONDecodeError):
        logger.exception('Failed to read S3 JSON', extra={'key': key})
        return None

def _parse_pytest_json(data: dict) -> dict:
    """Extract summary from pytest --json-report output."""
    summary = data.get('summary', {})
    return {
        'passed': summary.get('passed', 0),
        'failed': summary.get('failed', 0),
        'errors': summary.get('errors', 0),
        'total': summary.get('total', 0),
        'duration': data.get('duration', 0),
    }

def _parse_vitest_json(data: dict) -> dict:
    """Extract summary from vitest --reporter=json output."""
    return {
        'passed': data.get('numPassedTests', 0),
        'failed': data.get('numFailedTests', 0),
        'errors': 0,
        'total': data.get('numTotalTests', 0),
        'duration': data.get('testResults', [{}])[0].get('endTime', 0) if data.get('testResults') else 0,
    }

def _parse_playwright_json(data: dict) -> dict:
    """Extract summary from Playwright JSON reporter output."""
    stats = data.get('stats', {})
    return {
        'passed': stats.get('expected', 0),
        'failed': stats.get('unexpected', 0),
        'errors': stats.get('timedOut', 0),
        'total': stats.get('total', 0),
        'duration': stats.get('duration', 0),
    }

def _parse_coverage_json(data: dict) -> float:
    """Extract total coverage percentage from coverage.json."""
    totals = data.get('totals', {})
    return totals.get('percent_covered', 0.0)

@tracer.capture_lambda_handler
@metrics.log_metrics
def handler(event: dict, context) -> dict:
    """
    Called by Step Functions after CodeBuild test runner completes.
    event: { "projectId": "...", "runId": "...", "buildId": "...", "previousCoverage": 85.0 }
    """
    project_id = event.get('projectId')
    run_id = event.get('runId')
    previous_coverage = float(event.get('previousCoverage', 0))

    if not project_id or not run_id:
        return {'statusCode': 400, 'error': 'projectId and runId are required'}

    prefix = f'{run_id}/{project_id}/'
    findings = []

    # Parse backend results
    backend_data = _read_s3_json(f'{prefix}backend-results.json')
    backend_coverage_data = _read_s3_json(f'{prefix}backend-coverage.json')
    backend_summary = _parse_pytest_json(backend_data) if backend_data else None
    backend_coverage = _parse_coverage_json(backend_coverage_data) if backend_coverage_data else None

    # Parse frontend results
    frontend_data = _read_s3_json(f'{prefix}frontend-results.json')
    frontend_coverage_data = _read_s3_json(f'{prefix}frontend-coverage.json')
    frontend_summary = _parse_vitest_json(frontend_data) if frontend_data else None
    frontend_coverage = _parse_coverage_json(frontend_coverage_data) if frontend_coverage_data else None

    # Parse e2e results
    e2e_data = _read_s3_json(f'{prefix}e2e-results.json')
    e2e_summary = _parse_playwright_json(e2e_data) if e2e_data else None

    # Compute overall coverage (average of backend + frontend if both present)
    coverage_values = [c for c in [backend_coverage, frontend_coverage] if c is not None]
    overall_coverage = sum(coverage_values) / len(coverage_values) if coverage_values else None

    # Detect test failures
    for suite_name, summary in [('backend', backend_summary), ('frontend', frontend_summary), ('e2e', e2e_summary)]:
        if summary and summary['failed'] > 0:
            finding_id = str(uuid.uuid4())
            try:
                put_item(app_config.psp_findings_table, {
                    'findingId': finding_id,
                    'runId': run_id,
                    'projectId': project_id,
                    'type': 'TEST_FAILURE',
                    'severity': 'HIGH',
                    'title': f'{suite_name.capitalize()} tests failing: {summary["failed"]} failures',
                    'description': f'{summary["failed"]} of {summary["total"]} {suite_name} tests failed.',
                    'metadata': summary,
                    'autoFixable': suite_name != 'e2e',
                    'createdAt': int(time.time()),
                })
                findings.append(finding_id)
            except ClientError:
                logger.exception('Failed to write finding', extra={'findingId': finding_id, 'suite': suite_name})

    # Detect coverage drop
    if overall_coverage is not None and previous_coverage > 0:
        drop = previous_coverage - overall_coverage
        if drop >= app_config.coverage_drop_threshold_percent:
            finding_id = str(uuid.uuid4())
            severity = 'CRITICAL' if drop >= 10 else 'HIGH'
            try:
                put_item(app_config.psp_findings_table, {
                    'findingId': finding_id,
                    'runId': run_id,
                    'projectId': project_id,
                    'type': 'COVERAGE_DROP',
                    'severity': severity,
                    'title': f'Coverage dropped {drop:.1f}%',
                    'description': f'Coverage fell from {previous_coverage:.1f}% to {overall_coverage:.1f}%.',
                    'metadata': {'previous': previous_coverage, 'current': overall_coverage, 'drop': drop},
                    'autoFixable': False,
                    'createdAt': int(time.time()),
                })
                findings.append(finding_id)
            except ClientError:
                logger.exception('Failed to write coverage drop finding', extra={'findingId': finding_id})

    metrics.add_metric(name='FindingsCreated', unit=MetricUnit.Count, value=len(findings))

    # Determine status: FAILED if any test failures, PASSED otherwise
    has_failures = any(
        s and s['failed'] > 0
        for s in [backend_summary, frontend_summary, e2e_summary]
    )
    has_results = any(s is not None for s in [backend_summary, frontend_summary, e2e_summary])
    if has_failures:
        status = 'FAILED'
    elif has_results:
        status = 'PASSED'
    else:
        status = 'NO_RESULTS'

    return {
        'statusCode': 200,
        'projectId': project_id,
        'runId': run_id,
        'status': status,
        'findingsCount': len(findings),
        'backendSummary': backend_summary,
        'frontendSummary': frontend_summary,
        'e2eSummary': e2e_summary,
        'overallCoverage': overall_coverage if overall_coverage is not None else 0,
    }
