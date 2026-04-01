"""Guardian Auto-Approver Lambda.

Triggered by EventBridge when a CodePipeline manual approval action enters STARTED state.
Reads the guardian verdict from SSM and auto-approves if APPROVE, sends Slack if REJECT.
"""
import json
import os
import urllib.request
import boto3


codepipeline = boto3.client('codepipeline')
ssm = boto3.client('ssm')

SLACK_PARAM = os.environ.get('SLACK_WEBHOOK_PARAMETER', '/psp/slack-webhook-url')


def _get_approval_token(pipeline_name: str, stage_name: str, action_name: str) -> str | None:
    """Get the pending approval token from the pipeline state."""
    state = codepipeline.get_pipeline_state(name=pipeline_name)
    for stage in state.get('stageStates', []):
        if stage['stageName'] != stage_name:
            continue
        for action in stage.get('actionStates', []):
            if action['actionName'] != action_name:
                continue
            token = action.get('latestExecution', {}).get('token')
            return token
    return None


def _get_verdict(project_id: str) -> dict:
    """Read the guardian verdict from SSM."""
    param_name = f'/psp/guardian/{project_id}/verdict'
    try:
        resp = ssm.get_parameter(Name=param_name)
        return json.loads(resp['Parameter']['Value'])
    except ssm.exceptions.ParameterNotFound:
        return {'verdict': 'REJECT', 'summary': 'No guardian verdict found in SSM.', 'details': []}
    except Exception as e:
        return {'verdict': 'REJECT', 'summary': f'Error reading verdict: {e}', 'details': []}


def _send_slack(verdict: dict) -> None:
    """Send Slack notification with guardian verdict."""
    try:
        resp = ssm.get_parameter(Name=SLACK_PARAM, WithDecryption=True)
        webhook_url = resp['Parameter']['Value']
    except Exception:
        print(f'Could not retrieve Slack webhook from {SLACK_PARAM} — skipping notification')
        return

    project_id = verdict.get('projectId', 'unknown')
    is_approved = verdict['verdict'] == 'APPROVE'
    emoji = ':white_check_mark:' if is_approved else ':rotating_light:'
    status = 'APPROVED' if is_approved else 'REJECTED'
    color = '#36a64f' if is_approved else '#dc3545'

    details_text = '\n'.join(f'• {d}' for d in verdict.get('details', [])) or 'No details.'

    blocks = [
        {
            'type': 'header',
            'text': {'type': 'plain_text', 'text': f'{emoji} Deploy Guardian: {status}'},
        },
        {
            'type': 'section',
            'fields': [
                {'type': 'mrkdwn', 'text': f'*Project:*\n`{project_id}`'},
                {'type': 'mrkdwn', 'text': f'*Verdict:*\n{status}'},
            ],
        },
        {
            'type': 'section',
            'text': {'type': 'mrkdwn', 'text': f'*Summary:*\n{verdict.get("summary", "N/A")}'},
        },
    ]

    if not is_approved:
        blocks.append({
            'type': 'section',
            'text': {'type': 'mrkdwn', 'text': f'*Rejection Details:*\n{details_text}'},
        })
        blocks.append({
            'type': 'section',
            'text': {
                'type': 'mrkdwn',
                'text': (
                    ':point_right: *To override*, approve the Manual Approval action in '
                    'the AWS CodePipeline console or run:\n'
                    '```aws codepipeline put-approval-result '
                    f'--pipeline-name <pipeline> --stage-name Guardian '
                    f'--action-name DeployApproval '
                    '--result "summary=Human override,status=Approved" '
                    '--token <token>```'
                ),
            },
        })

    payload = json.dumps({'blocks': blocks}).encode()
    req = urllib.request.Request(
        webhook_url, data=payload, method='POST',
        headers={'Content-Type': 'application/json'},
    )
    try:
        with urllib.request.urlopen(req) as resp:
            resp.read()
        print('Slack notification sent')
    except Exception as e:
        print(f'Slack notification failed: {e}')


def handler(event, context):
    """EventBridge handler for CodePipeline approval actions."""
    detail = event.get('detail', {})
    pipeline_name = detail.get('pipeline', '')
    stage_name = detail.get('stage', '')
    action_name = detail.get('action', '')
    state = detail.get('state', '')

    print(f'Event: pipeline={pipeline_name}, stage={stage_name}, action={action_name}, state={state}')

    if state != 'STARTED':
        print(f'Ignoring non-STARTED state: {state}')
        return

    # Extract project ID from pipeline name (format: {projectId}-pipeline)
    project_id = pipeline_name.replace('-pipeline', '')
    if not project_id:
        print('Could not determine project ID from pipeline name')
        return

    verdict = _get_verdict(project_id)
    print(f'Guardian verdict for {project_id}: {verdict["verdict"]}')

    # Always send Slack notification
    _send_slack(verdict)

    if verdict['verdict'] == 'APPROVE':
        # Auto-approve the manual approval action
        token = _get_approval_token(pipeline_name, stage_name, action_name)
        if not token:
            print('Could not find approval token — approval may need manual action')
            return

        codepipeline.put_approval_result(
            pipelineName=pipeline_name,
            stageName=stage_name,
            actionName=action_name,
            result={
                'summary': f'Auto-approved by Deploy Guardian: {verdict.get("summary", "")}',
                'status': 'Approved',
            },
            token=token,
        )
        print(f'Auto-approved {pipeline_name} stage {stage_name}')

        # Clean up SSM parameter
        try:
            ssm.delete_parameter(Name=f'/psp/guardian/{project_id}/verdict')
        except Exception:
            pass
    else:
        print(f'REJECT — waiting for human approval. Reason: {verdict.get("summary", "")}')
