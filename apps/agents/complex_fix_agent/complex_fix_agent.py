"""Complex Fix Agent — admin-triggered CodeBuild entry point using Strands + Opus."""
import os
import sys
import time
import uuid

# Add shared layer to path
_shared = os.path.join(os.path.dirname(__file__), '..', 'shared')
if _shared not in sys.path:
    sys.path.insert(0, _shared)

from strands import Agent
from strands.models.bedrock import BedrockModel
from config import app_config
from db import get_project, update_item, put_item
from tools import (
    read_source_file, write_fix, write_test,
    run_verification_test, run_full_test_suite,
    run_health_check, get_coverage_diff, create_github_pr,
)

import boto3


def run_complex_fix_agent():
    """Main entry point — reads env vars set by CodeBuild."""
    project_id = os.environ['PROJECT_ID']
    run_id = os.environ['RUN_ID']
    finding_id = os.environ['FINDING_ID']
    fix_run_id = os.environ.get('FIX_RUN_ID', str(uuid.uuid4()))

    project = get_project(project_id)
    if not project:
        raise RuntimeError(f'Project {project_id} not found')

    repo = project['githubRepo']
    branch = project.get('branch', 'main')

    put_item(app_config.psp_complex_fix_runs_table, {
        'fixRunId': fix_run_id,
        'projectId': project_id,
        'runId': run_id,
        'findingId': finding_id,
        'status': 'IN_PROGRESS',
        'agentType': 'complex',
        'startedAt': int(time.time()),
    })

    # Complex agent always uses Opus
    model = BedrockModel(
        model_id=app_config.complex_fix_agent_model,
        max_tokens=app_config.bedrock_max_tokens,
        temperature=app_config.bedrock_temperature,
    )

    agent = Agent(
        model=model,
        tools=[
            read_source_file, write_fix, write_test,
            run_verification_test, run_full_test_suite,
            run_health_check, get_coverage_diff, create_github_pr,
        ],
        system_prompt=(
            f"You are an expert software engineer performing a complex fix on '{repo}' branch '{branch}'. "
            f"You have no write limit. You may write source files and test files. "
            f"Always run the full test suite and verify coverage does not drop before creating a PR. "
            f"Finding ID: {finding_id}"
        ),
    )

    ddb = boto3.resource('dynamodb', region_name=app_config.aws_region)
    findings_table = ddb.Table(app_config.psp_findings_table)
    finding = findings_table.get_item(Key={'findingId': finding_id}).get('Item', {})

    prompt = (
        f"Perform a comprehensive fix for:\n\n"
        f"Title: {finding.get('title', 'Unknown issue')}\n"
        f"Description: {finding.get('description', '')}\n"
        f"Severity: {finding.get('severity', 'UNKNOWN')}\n\n"
        f"Steps:\n"
        f"1. Read all relevant source and test files\n"
        f"2. Understand the root cause\n"
        f"3. Apply fixes and write/update tests as needed\n"
        f"4. Run the full test suite\n"
        f"5. Check coverage diff — ensure no regression\n"
        f"6. Run health check\n"
        f"7. Create a draft PR on branch 'complex-fix/{fix_run_id[:8]}'\n"
    )

    result = agent(prompt)

    update_item(app_config.psp_complex_fix_runs_table, {'fixRunId': fix_run_id}, {
        'status': 'COMPLETED',
        'completedAt': int(time.time()),
        'result': str(result)[:4000],
    })

    print(f'Complex fix agent completed. Result: {str(result)[:500]}')


if __name__ == '__main__':
    run_complex_fix_agent()
