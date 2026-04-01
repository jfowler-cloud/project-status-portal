"""Strands tools for the Complex Fix Agent — extended toolset, no write limit."""
import os
import subprocess
from pathlib import Path
from strands import tool

_DENYLIST = {
    '.env', '.env.local', '.env.production',
    'secrets.json', 'credentials',
    '.aws/credentials',
}

_REPO_ROOT = os.environ.get('CODEBUILD_SRC_DIR', '/tmp/repo')


def _check_path(filepath: str) -> str:
    resolved = Path(_REPO_ROOT) / filepath
    resolved = resolved.resolve()
    repo_root = Path(_REPO_ROOT).resolve()
    if not str(resolved).startswith(str(repo_root)):
        raise ValueError(f'Path {filepath} is outside the repo root')
    if resolved.name in _DENYLIST or any(part in _DENYLIST for part in resolved.parts):
        raise ValueError(f'Path {filepath} is in the denylist')
    return str(resolved)


def _run_cmd(command: str, timeout: int = 300) -> str:
    result = subprocess.run(
        command, shell=True, capture_output=True, text=True,
        cwd=_REPO_ROOT, timeout=timeout,
    )
    return f'Exit code: {result.returncode}\n{result.stdout}{result.stderr}'


@tool
def read_source_file(filepath: str) -> str:
    """Read a source file from the repository.

    Args:
        filepath: Path relative to repo root.
    """
    return Path(_check_path(filepath)).read_text(errors='replace')


@tool
def write_fix(filepath: str, content: str) -> str:
    """Write a fix to a source file (no write limit for complex agent).

    Args:
        filepath: Path relative to repo root.
        content: New file content.
    """
    abs_path = _check_path(filepath)
    Path(abs_path).parent.mkdir(parents=True, exist_ok=True)
    Path(abs_path).write_text(content)
    return f'Written {filepath}'


@tool
def write_test(filepath: str, content: str) -> str:
    """Write or update a test file.

    Args:
        filepath: Path relative to repo root.
        content: Test file content.
    """
    abs_path = _check_path(filepath)
    Path(abs_path).parent.mkdir(parents=True, exist_ok=True)
    Path(abs_path).write_text(content)
    return f'Written test {filepath}'


@tool
def run_verification_test(test_command: str) -> str:
    """Run a targeted test command.

    Args:
        test_command: Shell command (e.g. 'pytest tests/test_foo.py -x').
    """
    return _run_cmd(test_command, timeout=120)


@tool
def run_full_test_suite(suite: str) -> str:
    """Run the full test suite for a component.

    Args:
        suite: One of 'backend', 'frontend', 'e2e'.
    """
    commands = {
        'backend': 'uv run pytest --cov=. --cov-report=json -q',
        'frontend': 'npm run test:coverage',
        'e2e': 'npm run test:e2e',
    }
    cmd = commands.get(suite)
    if not cmd:
        return f'Unknown suite: {suite}. Choose from: {list(commands.keys())}'
    return _run_cmd(cmd, timeout=300)


@tool
def run_health_check(command: str) -> str:
    """Run a health check command (e.g. linting, type checking).

    Args:
        command: Shell command to run.
    """
    return _run_cmd(command, timeout=60)


@tool
def get_coverage_diff(before_json: str, after_json: str) -> str:
    """Compare two coverage.json files and return the diff summary.

    Args:
        before_json: Path to before-fix coverage.json.
        after_json: Path to after-fix coverage.json.
    """
    import json
    try:
        before = json.loads(Path(_check_path(before_json)).read_text())
        after = json.loads(Path(_check_path(after_json)).read_text())
        before_pct = before.get('totals', {}).get('percent_covered', 0)
        after_pct = after.get('totals', {}).get('percent_covered', 0)
        diff = after_pct - before_pct
        return f'Coverage: {before_pct:.1f}% -> {after_pct:.1f}% ({"+" if diff >= 0 else ""}{diff:.1f}%)'
    except Exception as e:
        return f'Could not compute coverage diff: {e}'


@tool
def create_github_pr(repo: str, branch_name: str, title: str, body: str) -> str:
    """Create a draft PR (GitHub or CodeCommit based on source type).

    Args:
        repo: GitHub repo in owner/name format (ignored for CodeCommit).
        branch_name: The branch containing the fix.
        title: PR title.
        body: PR description.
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
