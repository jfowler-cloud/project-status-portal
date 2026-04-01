"""Lambda handler for deprecation checking."""
import os
import sys
import time
import uuid

from aws_lambda_powertools import Logger, Tracer, Metrics
from aws_lambda_powertools.metrics import MetricUnit

# Add shared layer to path (CodeBuild sets LAMBDA_TASK_ROOT or we use relative)
_shared = os.path.join(os.path.dirname(__file__), '..', 'shared')
if _shared not in sys.path:
    sys.path.insert(0, _shared)

from config import app_config
from db import put_item

logger = Logger()
tracer = Tracer()
metrics = Metrics()


@tracer.capture_lambda_handler
@metrics.log_metrics
def handler(event: dict, context) -> dict:
    """
    Triggered by Step Functions with:
      { "projectId": "...", "runId": "...", "repoPath": "..." }
    Scans the checked-out repo for runtime deprecations and writes findings.
    """
    project_id = event.get('projectId')
    run_id = event.get('runId')
    repo_path = event.get('repoPath', '/tmp/repo')

    if not project_id or not run_id:
        return {'statusCode': 400, 'error': 'projectId and runId are required'}

    logger.info('Starting deprecation check', extra={'projectId': project_id, 'runId': run_id})

    try:
        from checker import scan_directory
        findings = scan_directory(repo_path)

        # Write each finding to PSP-Findings
        for finding in findings:
            finding_id = str(uuid.uuid4())
            put_item(app_config.psp_findings_table, {
                'findingId': finding_id,
                'runId': run_id,
                'projectId': project_id,
                'type': finding['type'],
                'severity': finding['severity'],
                'title': f"Runtime deprecation: {finding['runtime']}",
                'description': (
                    f"{finding['runtime']} reaches EOL on {finding['eolDate']} "
                    f"({finding['daysUntilEol']} days). Found in {finding['file']}:{finding['line']}"
                ),
                'metadata': finding,
                'createdAt': int(time.time()),
                'autoFixable': False,
            })

        metrics.add_metric(name='FindingsCount', unit=MetricUnit.Count, value=len(findings))
        logger.info('Deprecation check complete', extra={'findingsCount': len(findings)})

        return {
            'statusCode': 200,
            'projectId': project_id,
            'runId': run_id,
            'findingsCount': len(findings),
            'findings': findings,
        }

    except Exception as e:
        logger.exception('Deprecation check failed')
        return {'statusCode': 500, 'error': str(e)}
