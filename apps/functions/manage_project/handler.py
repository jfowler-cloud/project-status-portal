"""Lambda: CRUD operations for projects in PSP-Projects table."""
import re
import time
from aws_lambda_powertools import Logger, Tracer
from config import app_config
from db import get_table, put_item, update_item, get_project

logger = Logger()
tracer = Tracer()

REQUIRED_FIELDS = {'projectId', 'name', 'githubRepo'}
PROJECT_ID_PATTERN = re.compile(r'^[a-z0-9][a-z0-9\-]{1,62}[a-z0-9]$')


@tracer.capture_lambda_handler
def handler(event: dict, context) -> dict:
    """
    event: {
      "action": "create" | "update" | "delete" | "toggle",
      "project": { ... }   # for create/update
      "projectId": "..."   # for delete/toggle
      "disabled": bool     # for toggle
    }
    """
    action = event.get('action')

    if action == 'create':
        project = event.get('project', {})
        missing = REQUIRED_FIELDS - set(project.keys())
        if missing:
            return {'statusCode': 400, 'error': f'Missing fields: {missing}'}
        if not PROJECT_ID_PATTERN.match(project['projectId']):
            return {'statusCode': 400, 'error': 'projectId must be 3-64 lowercase alphanumeric characters or hyphens'}
        item = {
            'projectId': project['projectId'],
            'name': project['name'],
            'githubRepo': project['githubRepo'],
            'branch': project.get('branch', 'main'),
            'priority': project.get('priority', 'medium'),
            'highlyUtilized': project.get('highlyUtilized', False),
            'testCommands': project.get('testCommands', {}),
            'coverageDropThresholdPercent': project.get('coverageDropThresholdPercent', 5),
            'sourceType': project.get('sourceType', 'github'),
            'disabled': False,
            'consecutiveSetupFailures': 0,
            'createdAt': int(time.time()),
        }
        if project.get('codecommitRepo'):
            item['codecommitRepo'] = project['codecommitRepo']
        if project.get('codecommitRegion'):
            item['codecommitRegion'] = project['codecommitRegion']
        put_item(app_config.psp_projects_table, item)
        logger.info('Project created', extra={'projectId': item['projectId']})
        return {'statusCode': 200, 'project': item}

    elif action == 'update':
        project = event.get('project', {})
        project_id = project.get('projectId')
        if not project_id:
            return {'statusCode': 400, 'error': 'projectId is required'}
        if not get_project(project_id):
            return {'statusCode': 404, 'error': f'Project {project_id} not found'}
        allowed = {'name', 'githubRepo', 'branch', 'priority', 'highlyUtilized',
                   'testCommands', 'coverageDropThresholdPercent',
                   'sourceType', 'codecommitRepo', 'codecommitRegion'}
        updates = {k: v for k, v in project.items() if k in allowed}
        if not updates:
            return {'statusCode': 400, 'error': 'No updatable fields provided'}
        updated = update_item(app_config.psp_projects_table, {'projectId': project_id}, updates)
        logger.info('Project updated', extra={'projectId': project_id})
        return {'statusCode': 200, 'project': updated}

    elif action == 'delete':
        project_id = event.get('projectId')
        if not project_id:
            return {'statusCode': 400, 'error': 'projectId is required'}
        get_table(app_config.psp_projects_table).delete_item(Key={'projectId': project_id})
        logger.info('Project deleted', extra={'projectId': project_id})
        return {'statusCode': 200, 'projectId': project_id}

    elif action == 'toggle':
        project_id = event.get('projectId')
        disabled = event.get('disabled')
        if not project_id or disabled is None:
            return {'statusCode': 400, 'error': 'projectId and disabled are required'}
        updates: dict = {'disabled': disabled}
        if not disabled:
            updates['consecutiveSetupFailures'] = 0
        updated = update_item(app_config.psp_projects_table, {'projectId': project_id}, updates)
        logger.info('Project toggled', extra={'projectId': project_id, 'disabled': disabled})
        return {'statusCode': 200, 'project': updated}

    return {'statusCode': 400, 'error': f'Unknown action: {action}'}
