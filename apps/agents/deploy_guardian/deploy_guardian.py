"""Deploy Guardian Agent — pre-deploy safety analysis using Strands + Opus.

Runs in CodeBuild as a pipeline step. Analyzes `cdk diff` output for dangerous
changes (data loss, cost spikes, security regressions, availability impact).

Writes a structured verdict to SSM Parameter Store for the auto-approver Lambda.
Always exits 0 — the pipeline ManualApproval step handles gating.
"""
import json
import os
import sys

_shared = os.path.join(os.path.dirname(__file__), '..', 'shared')
if _shared not in sys.path:
    sys.path.insert(0, _shared)

from strands import Agent
from strands.models.bedrock import BedrockModel
from tools import (
    read_cdk_diff, read_source_file,
    read_cloudformation_template, list_stack_resources,
    get_current_stack_template,
)

import boto3

SYSTEM_PROMPT = """\
You are a Deploy Guardian — an expert cloud infrastructure safety reviewer.
Your job is to analyze CDK diff output and determine whether a deployment is safe
to proceed to production.

You MUST evaluate the diff against this safety rubric:

## DATA LOSS (Critical)
- DynamoDB table replacements or deletions
- S3 bucket removals
- RemovalPolicy changes from RETAIN to DESTROY
- RDS/Aurora instance replacements
- Any resource replacement that causes data loss

## SECURITY (Critical)
- IAM policy broadening (adding wildcards to resources or actions)
- Cognito User Pool replacement (loses all users)
- Security group rule additions that open broad access
- Removal of encryption settings
- KMS key deletions

## COST (High)
- Switching from on-demand to provisioned capacity at high levels
- Adding NAT gateways, large EC2 instances, or new CloudFront distributions
- Significant compute type upgrades
- New resources that incur ongoing costs > $50/month estimated

## AVAILABILITY (High)
- Replacing stateful resources (causes downtime)
- Removing CloudWatch alarms or monitoring
- Reducing replicas or capacity below safe levels
- Changes to DNS or certificate resources

## BLAST RADIUS (Medium)
- Changes touching more than 15 resources
- Cross-stack dependency modifications
- Changes to shared infrastructure (auth, networking)

After your analysis, you MUST output your verdict as a JSON block on its own line,
formatted exactly like this:

GUARDIAN_VERDICT: {"verdict": "APPROVE", "summary": "brief summary", "details": []}

or:

GUARDIAN_VERDICT: {"verdict": "REJECT", "summary": "brief summary", "details": ["reason 1", "reason 2"]}

The verdict MUST be APPROVE or REJECT. When in doubt, REJECT — a human can override.
"""


def _write_verdict_to_ssm(project_id: str, verdict: dict) -> None:
    """Write the guardian verdict to SSM for the auto-approver Lambda."""
    ssm = boto3.client('ssm', region_name=os.environ.get('AWS_DEFAULT_REGION', 'us-east-1'))
    param_name = f'/psp/guardian/{project_id}/verdict'
    ssm.put_parameter(
        Name=param_name,
        Value=json.dumps(verdict),
        Type='String',
        Overwrite=True,
    )
    print(f'Verdict written to SSM: {param_name}')


def _parse_verdict(result_text: str) -> dict:
    """Extract the GUARDIAN_VERDICT JSON from the agent's response."""
    for line in str(result_text).split('\n'):
        line = line.strip()
        if line.startswith('GUARDIAN_VERDICT:'):
            json_str = line[len('GUARDIAN_VERDICT:'):].strip()
            try:
                return json.loads(json_str)
            except json.JSONDecodeError:
                pass
    # If agent didn't produce structured output, default to REJECT
    return {
        'verdict': 'REJECT',
        'summary': 'Agent did not produce a structured verdict — defaulting to REJECT for safety.',
        'details': ['Unstructured agent output — manual review required.'],
    }


def run_deploy_guardian():
    """Main entry point — reads env vars set by CodeBuild."""
    project_id = os.environ['PROJECT_ID']
    deployment_tier = os.environ.get('DEPLOYMENT_TIER', 'testing')
    guardian_model = os.environ.get(
        'GUARDIAN_MODEL', 'us.anthropic.claude-opus-4-5-20251101-v1:0'
    )

    print(f'Deploy Guardian starting for project: {project_id}')
    print(f'Deployment tier: {deployment_tier}')
    print(f'Model: {guardian_model}')

    model = BedrockModel(
        model_id=guardian_model,
        max_tokens=8192,
        temperature=0.1,
    )

    agent = Agent(
        model=model,
        tools=[
            read_cdk_diff, read_source_file,
            read_cloudformation_template, list_stack_resources,
            get_current_stack_template,
        ],
        system_prompt=SYSTEM_PROMPT,
    )

    prompt = (
        f"Analyze the pending CDK deployment for project '{project_id}' "
        f"with deployment tier '{deployment_tier}'.\n\n"
        f"Steps:\n"
        f"1. Run `read_cdk_diff` with tier '{deployment_tier}' to see what will change\n"
        f"2. If there are significant changes, inspect the relevant CloudFormation "
        f"templates and current stack resources for context\n"
        f"3. Evaluate all changes against the safety rubric\n"
        f"4. Output your GUARDIAN_VERDICT\n\n"
        f"If the diff shows no changes or only safe changes (new Lambda code, "
        f"log retention updates, tag changes, etc.), APPROVE.\n"
        f"If the diff shows any dangerous changes from the rubric, REJECT with details."
    )

    result = agent(prompt)
    result_text = str(result)
    print(f'Agent result:\n{result_text}')

    verdict = _parse_verdict(result_text)
    verdict['projectId'] = project_id
    print(f'Parsed verdict: {json.dumps(verdict, indent=2)}')

    _write_verdict_to_ssm(project_id, verdict)

    # Always exit 0 — the ManualApproval step handles gating
    print(f'Deploy Guardian completed: {verdict["verdict"]}')


if __name__ == '__main__':
    run_deploy_guardian()
