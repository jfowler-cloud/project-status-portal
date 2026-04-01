"""GitHub REST API helpers using a fine-grained PAT from Secrets Manager."""
import json
import urllib.request
import urllib.error
import boto3
from config import app_config

_secret_cache: dict[str, str] = {}


def _get_github_token() -> str:
    """Fetch GitHub PAT from Secrets Manager (cached per process)."""
    key = app_config.github_token_secret_name
    if key not in _secret_cache:
        client = boto3.client('secretsmanager', region_name=app_config.aws_region)
        resp = client.get_secret_value(SecretId=key)
        _secret_cache[key] = resp['SecretString']
    return _secret_cache[key]


def _gh_request(method: str, path: str, body: dict | None = None) -> dict:
    """Make an authenticated GitHub API request."""
    token = _get_github_token()
    url = f'https://api.github.com{path}'
    data = json.dumps(body).encode() if body else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            'Authorization': f'Bearer {token}',
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'Content-Type': 'application/json',
        },
    )
    try:
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f'GitHub API error {e.code}: {e.read().decode()}') from e


def get_default_branch_sha(repo: str, branch: str) -> str:
    """Get the latest commit SHA for a branch."""
    data = _gh_request('GET', f'/repos/{repo}/git/ref/heads/{branch}')
    return data['object']['sha']


def create_branch(repo: str, branch_name: str, from_sha: str) -> None:
    """Create a new branch from a given SHA."""
    _gh_request('POST', f'/repos/{repo}/git/refs', {
        'ref': f'refs/heads/{branch_name}',
        'sha': from_sha,
    })


def get_file_content(repo: str, path: str, branch: str) -> tuple[str, str]:
    """Return (decoded_content, sha) for a file."""
    import base64
    data = _gh_request('GET', f'/repos/{repo}/contents/{path}?ref={branch}')
    return base64.b64decode(data['content']).decode(), data['sha']


def update_file(repo: str, path: str, message: str, content: str, sha: str, branch: str) -> None:
    """Commit a file update to a branch."""
    import base64
    _gh_request('PUT', f'/repos/{repo}/contents/{path}', {
        'message': message,
        'content': base64.b64encode(content.encode()).decode(),
        'sha': sha,
        'branch': branch,
    })


def create_pull_request(repo: str, title: str, body: str, head: str, base: str) -> str:
    """Create a draft PR and return its URL."""
    data = _gh_request('POST', f'/repos/{repo}/pulls', {
        'title': title,
        'body': body,
        'head': head,
        'base': base,
        'draft': True,
    })
    return data['html_url']
