"""DynamoDB helpers shared across agents and functions."""
import boto3
from boto3.dynamodb.conditions import Key
from typing import Optional
from config import app_config

dynamodb = boto3.resource('dynamodb', region_name=app_config.aws_region)


def get_table(name: str):
    return dynamodb.Table(name)


def get_project(project_id: str) -> Optional[dict]:
    """Fetch a project by ID from PSP-Projects."""
    table = get_table(app_config.psp_projects_table)
    return table.get_item(Key={'projectId': project_id}).get('Item')


def get_test_run(run_id: str) -> Optional[dict]:
    """Fetch a test run by ID from PSP-TestRuns."""
    table = get_table(app_config.psp_test_runs_table)
    return table.get_item(Key={'runId': run_id}).get('Item')


def get_project_run(run_id: str, project_id: str) -> Optional[dict]:
    """Fetch a project run from PSP-ProjectRuns."""
    table = get_table(app_config.psp_project_runs_table)
    return table.get_item(Key={'runId': run_id, 'projectId': project_id}).get('Item')


def get_complex_fix_run(fix_run_id: str) -> Optional[dict]:
    """Fetch a complex fix run by ID."""
    table = get_table(app_config.psp_complex_fix_runs_table)
    return table.get_item(Key={'fixRunId': fix_run_id}).get('Item')


def list_projects() -> list[dict]:
    """Scan all projects (small table, scan is fine)."""
    table = get_table(app_config.psp_projects_table)
    return table.scan().get('Items', [])


def list_project_runs(run_id: str) -> list[dict]:
    """Query all project runs for a given test run."""
    table = get_table(app_config.psp_project_runs_table)
    resp = table.query(
        KeyConditionExpression=Key('runId').eq(run_id),
    )
    return resp.get('Items', [])


def list_findings_by_run(run_id: str, project_id: str) -> list[dict]:
    """Query findings for a specific project run."""
    table = get_table(app_config.psp_findings_table)
    resp = table.query(
        IndexName='RunProjectIndex',
        KeyConditionExpression=Key('runId').eq(run_id) & Key('projectId').eq(project_id),
    )
    return resp.get('Items', [])


def list_findings_by_project(project_id: str) -> list[dict]:
    """Query all findings for a project."""
    table = get_table(app_config.psp_findings_table)
    resp = table.query(
        IndexName='ProjectIndex',
        KeyConditionExpression=Key('projectId').eq(project_id),
    )
    return resp.get('Items', [])


def put_item(table_name: str, item: dict) -> None:
    """Put an item into a table."""
    get_table(table_name).put_item(Item=item)


def update_item(table_name: str, key: dict, updates: dict) -> dict:
    """Update specific attributes on an item. Returns updated attributes."""
    expr_parts = []
    attr_names = {}
    attr_values = {}
    for i, (k, v) in enumerate(updates.items()):
        placeholder = f'#a{i}'
        value_key = f':v{i}'
        expr_parts.append(f'{placeholder} = {value_key}')
        attr_names[placeholder] = k
        attr_values[value_key] = v
    table = get_table(table_name)
    resp = table.update_item(
        Key=key,
        UpdateExpression='SET ' + ', '.join(expr_parts),
        ExpressionAttributeNames=attr_names,
        ExpressionAttributeValues=attr_values,
        ReturnValues='ALL_NEW',
    )
    return resp.get('Attributes', {})
