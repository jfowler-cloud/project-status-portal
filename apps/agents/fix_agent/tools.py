"""Strands tools for the Fix Agent (CodeBuild)."""
import os
import subprocess
from pathlib import Path
from strands import tool

# Safety limits
_MAX_WRITES = 3
_write_count = 0

_DENYLIST = {
    '.env', '.env.local', '.env.production',
    'secrets.json', 'credentials',
    '.aws/credentials',
}

_REPO_ROOT = os.environ.get('CODEBUILD_SRC_DIR', '/tmp/repo')


def _check_path(filepath: str) -> str:
    """Resolve and validate a path is inside the repo and not denylisted."""
    resolved = Path(_REPO_ROOT) / filepath
    resolved = resolved.resolve()
    repo_root = Path(_REPO_ROOT).resolve()
    if not str(resolved).startswith(str(repo_root)):
        raise ValueError(f'Path {filepath} is outside the repo root')
    if resolved.name in _DENYLIST or any(part in _DENYLIST for part in resolved.parts):
        raise ValueError(f'Path {filepath} is in the denylist')
    return str(resolved)


@tool
def read_source_file(filepath: str) -> str:
    """Read a source file from the repository.

    Args:
        filepath: Path relative to repo root.

    Returns:
        File contents as a string.
    """
    abs_path = _check_path(filepath)
    return Path(abs_path).read_text(errors='replace')


@tool
def write_fix(filepath: str, content: str) -> str:
    """Write a fix to a source file. Limited to 3 writes per agent run.

    Args:
        filepath: Path relative to repo root.
        content: New file content.

    Returns:
        Confirmation message.
    """
    global _write_count
    if _write_count >= _MAX_WRITES:
        raise RuntimeError(f'Write limit of {_MAX_WRITES} reached. Cannot write more files.')
    abs_path = _check_path(filepath)
    Path(abs_path).write_text(content)
    _write_count += 1
    return f'Written {filepath} ({_write_count}/{_MAX_WRITES} writes used)'


@tool
def run_verification_test(test_command: str) -> str:
    """Run a verification test command and return output.

    Args:
        test_command: Shell command to run (e.g. 'pytest tests/test_foo.py -x').

    Returns:
        Combined stdout/stderr output.
    """
    result = subprocess.run(
        test_command,
        shell=True,
        capture_output=True,
        text=True,
        cwd=_REPO_ROOT,
        timeout=120,
    )
    output = result.stdout + result.stderr
    return f'Exit code: {result.returncode}\n{output}'


@tool
def create_github_pr(repo: str, branch_name: str, title: str, body: str) -> str:
    """Create a draft PR with the fix changes (GitHub or CodeCommit based on source type).

    Args:
        repo: GitHub repo in owner/name format (ignored for CodeCommit).
        branch_name: The branch containing the fix.
        title: PR title.
        body: PR description.

    Returns:
        PR URL or PR ID.
    """
    import sys
    _shared = os.path.join(os.path.dirname(__file__), '..', 'shared')
    if _shared not in sys.path:
        sys.path.insert(0, _shared)

    source_type = os.environ.get('PSP_SOURCE_TYPE', 'github')

    if source_type == 'codecommit':
        from codecommit_client import push_branch_to_codecommit, create_pull_request as cc_create_pr
        cc_repo = os.environ['PSP_CODECOMMIT_REPO']
        cc_region = os.environ.get('PSP_CODECOMMIT_REGION', 'us-east-1')
        target_branch = os.environ.get('PSP_PR_TARGET_BRANCH', 'dev')
        push_branch_to_codecommit(_REPO_ROOT, branch_name)
        return cc_create_pr(cc_repo, title, body, branch_name, target_branch, cc_region)
    else:
        from github_client import create_pull_request
        from config import app_config
        return create_pull_request(repo, title, body, branch_name, app_config.github_token_secret_name)
