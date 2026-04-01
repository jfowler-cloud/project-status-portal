"""Deprecation checker — scans project source for runtime/dependency references."""
import json
import re
import os
from datetime import date, datetime
from pathlib import Path
from typing import Optional
from config import app_config

_RUNTIMES_JSON = Path(__file__).parent / 'runtimes.json'

# Patterns to detect runtime references in source files
_RUNTIME_PATTERNS = [
    (re.compile(r'Runtime\.(\w+)', re.IGNORECASE), 'cdk'),
    (re.compile(r'"Runtime":\s*"([^"]+)"'), 'cfn'),
    (re.compile(r"runtime:\s*['\"]([^'\"]+)['\"]"), 'yaml'),
    (re.compile(r'python(\d+\.\d+)'), 'python'),
    (re.compile(r'nodejs(\d+\.x)'), 'nodejs'),
]

_SEVERITY_THRESHOLDS = {
    'CRITICAL': app_config.coverage_drop_threshold_percent,  # reuse config field
}


def _load_eol_dates() -> dict[str, date]:
    """Load EOL dates from bundled runtimes.json."""
    with open(_RUNTIMES_JSON) as f:
        raw = json.load(f)
    return {k: datetime.strptime(v, '%Y-%m-%d').date() for k, v in raw.items()}


def _days_until_eol(eol: date) -> int:
    return (eol - date.today()).days


def _severity_for_days(days: int) -> Optional[str]:
    thresholds = app_config.coverage_drop_threshold_percent  # not used here
    critical = 30
    high = 90
    medium = 180
    if days <= critical:
        return 'CRITICAL'
    if days <= high:
        return 'HIGH'
    if days <= medium:
        return 'MEDIUM'
    return None


def scan_file(filepath: str) -> list[dict]:
    """Scan a single file for runtime references and return findings."""
    findings = []
    try:
        content = Path(filepath).read_text(errors='ignore')
    except OSError:
        return findings

    eol_dates = _load_eol_dates()

    for pattern, source_type in _RUNTIME_PATTERNS:
        for match in pattern.finditer(content):
            runtime_raw = match.group(1).lower().replace('_', '.').replace(' ', '')
            # Normalise: python3_9 -> python3.9, nodejs18_x -> nodejs18.x
            runtime_key = re.sub(r'(\d)_(\d)', r'\1.\2', runtime_raw)
            runtime_key = re.sub(r'_x$', '.x', runtime_key)

            if runtime_key not in eol_dates:
                continue

            eol = eol_dates[runtime_key]
            days = _days_until_eol(eol)
            severity = _severity_for_days(days)
            if severity is None:
                continue

            findings.append({
                'type': 'RUNTIME_DEPRECATION',
                'runtime': runtime_key,
                'eolDate': eol.isoformat(),
                'daysUntilEol': days,
                'severity': severity,
                'file': filepath,
                'line': content[:match.start()].count('\n') + 1,
                'sourceType': source_type,
            })

    return findings


def scan_directory(root: str, extensions: list[str] | None = None) -> list[dict]:
    """Recursively scan a directory for deprecation findings."""
    if extensions is None:
        extensions = ['.py', '.ts', '.js', '.json', '.yaml', '.yml']

    all_findings = []
    for dirpath, dirnames, filenames in os.walk(root):
        # Skip common non-source dirs
        dirnames[:] = [d for d in dirnames if d not in ('node_modules', '.venv', '__pycache__', '.git', 'dist', 'build')]
        for fname in filenames:
            if any(fname.endswith(ext) for ext in extensions):
                all_findings.extend(scan_file(os.path.join(dirpath, fname)))

    return all_findings
