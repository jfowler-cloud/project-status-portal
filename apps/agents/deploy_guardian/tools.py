"""Strands tools for the Deploy Guardian — read-only analysis of CDK diffs."""
import json
import os
import subprocess
from pathlib import Path
from strands import tool


_REPO_ROOT = os.environ.get('CODEBUILD_SRC_DIR', '/tmp/repo')


def _run_cmd(command: str, timeout: int = 300) -> str:
    result = subprocess.run(
        command, shell=True, capture_output=True, text=True,
        cwd=_REPO_ROOT, timeout=timeout,
    )
    return f'Exit code: {result.returncode}\n{result.stdout}{result.stderr}'


@tool
def read_cdk_diff(deployment_tier: str) -> str:
    """Run cdk diff against live stacks and return the full diff output.

    Args:
        deployment_tier: The CDK deployment tier context value (e.g. 'testing', 'optimized', 'premium').
    """
    cmd = (
        f'cd {_REPO_ROOT}/apps/infra && npm ci --quiet 2>/dev/null && '
        f'npx cdk diff --no-color -c deploymentTier={deployment_tier} 2>&1 || true'
    )
    return _run_cmd(cmd, timeout=300)


@tool
def read_source_file(filepath: str) -> str:
    """Read a source file from the repository for context during analysis.

    Args:
        filepath: Path relative to repo root.
    """
    resolved = (Path(_REPO_ROOT) / filepath).resolve()
    repo_root = Path(_REPO_ROOT).resolve()
    if not str(resolved).startswith(str(repo_root)):
        raise ValueError(f'Path {filepath} is outside the repo root')
    return resolved.read_text(errors='replace')


@tool
def read_cloudformation_template(stack_name: str) -> str:
    """Read the synthesized CloudFormation template for a stack from cdk.out.

    Args:
        stack_name: Name of the stack (e.g. 'PSP-Database', 'PSP-Functions').
    """
    cdk_out = Path(_REPO_ROOT) / 'apps' / 'infra' / 'cdk.out'
    for pattern in [f'{stack_name}.template.json', f'*{stack_name}*.template.json']:
        matches = list(cdk_out.glob(pattern))
        if matches:
            return matches[0].read_text(errors='replace')
    templates = [f.name for f in cdk_out.glob('*.template.json')]
    return f'Template not found for {stack_name}. Available: {templates}'


@tool
def list_stack_resources(stack_name: str) -> str:
    """List the current deployed resources in a CloudFormation stack.

    Args:
        stack_name: Name of the deployed CloudFormation stack.
    """
    import boto3
    cfn = boto3.client('cloudformation', region_name=os.environ.get('AWS_DEFAULT_REGION', 'us-east-1'))
    try:
        paginator = cfn.get_paginator('list_stack_resources')
        resources = []
        for page in paginator.paginate(StackName=stack_name):
            for r in page['StackResourceSummaries']:
                resources.append({
                    'logicalId': r['LogicalResourceId'],
                    'type': r['ResourceType'],
                    'status': r['ResourceStatus'],
                    'physicalId': r.get('PhysicalResourceId', 'N/A'),
                })
        return json.dumps(resources, indent=2)
    except Exception as e:
        return f'Error listing resources for {stack_name}: {e}'


@tool
def get_current_stack_template(stack_name: str) -> str:
    """Fetch the currently deployed CloudFormation template for comparison.

    Args:
        stack_name: Name of the deployed CloudFormation stack.
    """
    import boto3
    cfn = boto3.client('cloudformation', region_name=os.environ.get('AWS_DEFAULT_REGION', 'us-east-1'))
    try:
        resp = cfn.get_template(StackName=stack_name, TemplateStage='Processed')
        body = resp['TemplateBody']
        if isinstance(body, dict):
            return json.dumps(body, indent=2)
        return str(body)
    except Exception as e:
        return f'Error fetching template for {stack_name}: {e}'
