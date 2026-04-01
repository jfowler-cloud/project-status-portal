"""Lambda: list findings by run or project."""

from aws_lambda_powertools import Logger, Tracer, Metrics

from db import list_findings_by_run, list_findings_by_project

logger = Logger()
tracer = Tracer()
metrics = Metrics()

@tracer.capture_lambda_handler
@metrics.log_metrics
def handler(event: dict, context) -> dict:
    """
    event: { "projectId": "...", "runId": "..." (optional) }
    If runId provided, returns findings for that specific run.
    Otherwise returns all findings for the project.
    """
    project_id = event.get('projectId')
    run_id = event.get('runId')

    if not project_id:
        return {'statusCode': 400, 'error': 'projectId is required'}

    if run_id:
        findings = list_findings_by_run(run_id, project_id)
    else:
        findings = list_findings_by_project(project_id)

    return {
        'statusCode': 200,
        'findings': findings,
        'count': len(findings),
    }
