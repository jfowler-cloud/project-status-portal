"""Fix Agent — CodeBuild entry point using Strands."""
import os
import sys
import time

# Add shared layer to path
_shared = os.path.join(os.path.dirname(__file__), '..', 'shared')
if _shared not in sys.path:
    sys.path.insert(0, _shared)

from strands import Agent
from strands.models.bedrock import BedrockModel
from config import app_config
from db import get_project, update_item, put_item
from tools import read_source_file, write_fix, run_verification_test, create_github_pr

import boto3
import uuid


def run_fix_agent():
    """Main entry point — reads env vars set by CodeBuild/Step Functions."""
    project_id = os.environ['PROJECT_ID']
    run_id = os.environ['RUN_ID']
    finding_id = os.environ['FINDING_ID']
    fix_run_id = os.environ.get('FIX_RUN_ID', str(uuid.uuid4()))

    project = get_project(project_id)
    if not project:
        raise RuntimeError(f'Project {project_id} not found')

    repo = project['githubRepo']
    branch = project.get('branch', 'main')

    # Mark fix run as in-progress
    put_item(app_config.psp_complex_fix_runs_table, {
        'fixRunId': fix_run_id,
        'projectId': project_id,
        'runId': run_id,
        'findingId': finding_id,
        'status': 'IN_PROGRESS',
        'agentType': 'fix',
        'startedAt': int(time.time()),
    })

    model = BedrockModel(
        model_id=app_config.fix_agent_model,
        max_tokens=app_config.bedrock_max_tokens,
        temperature=app_config.bedrock_temperature,
    )

    agent = Agent(
        model=model,
        tools=[read_source_file, write_fix, run_verification_test, create_github_pr],
        system_prompt=(
            f"You are a software fix agent. Your task is to fix a failing test or deprecation issue "
            f"in the repository '{repo}' on branch '{branch}'. "
            f"You may read files, write up to 3 fixes, run verification tests, and create a draft PR. "
            f"Always verify your fix passes tests before creating a PR. "
            f"Finding ID: {finding_id}"
        ),
    )

    # Fetch finding details
    ddb = boto3.resource('dynamodb', region_name=app_config.aws_region)
    findings_table = ddb.Table(app_config.psp_findings_table)
    finding = findings_table.get_item(Key={'findingId': finding_id}).get('Item', {})

    prompt = (
        f"Fix the following issue in the repository:\n\n"
        f"Title: {finding.get('title', 'Unknown issue')}\n"
        f"Description: {finding.get('description', '')}\n"
        f"Severity: {finding.get('severity', 'UNKNOWN')}\n\n"
        f"Steps:\n"
        f"1. Read the relevant source files\n"
        f"2. Apply the minimal fix\n"
        f"3. Run verification tests\n"
        f"4. Create a draft PR on branch 'fix/{fix_run_id[:8]}'\n"
    )

    result = agent(prompt)

    # Update fix run status
    update_item(app_config.psp_complex_fix_runs_table, {'fixRunId': fix_run_id}, {
        'status': 'COMPLETED',
        'completedAt': int(time.time()),
        'result': str(result)[:4000],
    })

    print(f'Fix agent completed. Result: {str(result)[:500]}')


if __name__ == '__main__':
    run_fix_agent()
