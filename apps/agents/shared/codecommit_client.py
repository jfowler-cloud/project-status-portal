"""CodeCommit API helpers for cross-account PR creation."""
import os
import subprocess
import boto3


def _get_codecommit_client(region: str):
    """Get a CodeCommit client using cross-account assumed role credentials."""
    role_arn = os.environ.get('CODECOMMIT_ROLE_ARN', '')
    if role_arn:
        sts = boto3.client('sts')
        creds = sts.assume_role(
            RoleArn=role_arn,
            RoleSessionName='psp-fix-agent',
        )['Credentials']
        return boto3.client(
            'codecommit',
            region_name=region,
            aws_access_key_id=creds['AccessKeyId'],
            aws_secret_access_key=creds['SecretAccessKey'],
            aws_session_token=creds['SessionToken'],
        )
    return boto3.client('codecommit', region_name=region)


def push_branch_to_codecommit(repo_dir: str, branch_name: str) -> None:
    """Push the current working tree as a new branch to CodeCommit.

    Assumes git-remote-codecommit is installed and cross-account
    credentials are already exported in the environment (done in buildspec).
    """
    repo = os.environ['PSP_CODECOMMIT_REPO']
    region = os.environ.get('PSP_CODECOMMIT_REGION', 'us-east-1')

    subprocess.run(
        ['git', 'remote', 'add', 'codecommit', f'codecommit::{region}://{repo}'],
        cwd=repo_dir,
        check=False,  # may already exist
    )
    subprocess.run(
        ['git', 'checkout', '-b', branch_name],
        cwd=repo_dir,
        check=True,
    )
    subprocess.run(
        ['git', 'add', '-A'],
        cwd=repo_dir,
        check=True,
    )
    subprocess.run(
        ['git', 'commit', '-m', f'fix: automated fix on branch {branch_name}'],
        cwd=repo_dir,
        check=True,
    )
    subprocess.run(
        ['git', 'push', 'codecommit', branch_name],
        cwd=repo_dir,
        check=True,
    )


def create_pull_request(
    repo_name: str,
    title: str,
    description: str,
    source_branch: str,
    target_branch: str = 'dev',
    region: str = 'us-east-1',
) -> str:
    """Create a CodeCommit pull request and return the PR ID."""
    client = _get_codecommit_client(region)
    resp = client.create_pull_request(
        title=title,
        description=description,
        targets=[{
            'repositoryName': repo_name,
            'sourceReference': source_branch,
            'destinationReference': target_branch,
        }],
    )
    pr_id = resp['pullRequest']['pullRequestId']
    return f'CodeCommit PR #{pr_id} created: {source_branch} -> {target_branch} in {repo_name}'
