"""Lambda: poll run and project run statuses."""

from aws_lambda_powertools import Logger, Tracer, Metrics

from db import get_test_run, list_project_runs

logger = Logger()
tracer = Tracer()
metrics = Metrics()

@tracer.capture_lambda_handler
@metrics.log_metrics
def handler(event: dict, context) -> dict:
    """
    event: { "runId": "..." }
    Returns the top-level run + all project run statuses.
    """
    run_id = event.get('runId')
    if not run_id:
        return {'statusCode': 400, 'error': 'runId is required'}

    run = get_test_run(run_id)
    if not run:
        return {'statusCode': 404, 'error': f'Run {run_id} not found'}

    project_runs = list_project_runs(run_id)

    return {
        'statusCode': 200,
        'run': run,
        'projectRuns': project_runs,
    }
