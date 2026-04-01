#!/usr/bin/env python3
"""Backend E2E smoke test: trigger a run, poll until completion, verify results.

Usage:
    python scripts/smoke-test.py [--project-id PROJECT_ID] [--timeout SECONDS] [--region REGION]

Requires AWS credentials with Lambda invoke + DynamoDB read permissions.
Designed for deployed environments (dev or staging).

Exit codes:
    0 — All checks passed
    1 — Test failed (assertion error)
    2 — Timeout waiting for run to complete
    3 — Infrastructure error (Lambda invoke failed, missing resources)
"""
import argparse
import json
import sys
import time

import boto3


def invoke_lambda(client, function_name: str, payload: dict) -> dict:
    """Invoke a Lambda function and return the parsed response."""
    resp = client.invoke(
        FunctionName=function_name,
        InvocationType='RequestResponse',
        Payload=json.dumps(payload),
    )
    body = json.loads(resp['Payload'].read().decode())
    if resp.get('FunctionError'):
        raise RuntimeError(f'{function_name} failed: {body}')
    return body


def wait_for_completion(lambda_client, function_prefix: str, run_id: str,
                        timeout: int, poll_interval: int = 10) -> dict:
    """Poll get_run_status until the run completes or times out."""
    deadline = time.time() + timeout
    last_status = None

    while time.time() < deadline:
        result = invoke_lambda(lambda_client, f'{function_prefix}get-run-status', {
            'runId': run_id,
        })

        if result.get('statusCode') != 200:
            print(f'  [WARN] get_run_status returned {result.get("statusCode")}: {result.get("error")}')
            time.sleep(poll_interval)
            continue

        run = result.get('run', {})
        status = run.get('status', 'UNKNOWN')
        project_runs = result.get('projectRuns', [])

        if status != last_status:
            completed = sum(1 for pr in project_runs if pr.get('status') not in ('RUNNING', 'QUEUED', None))
            total = len(project_runs)
            print(f'  Run {run_id[:8]}... status={status} projects={completed}/{total}')
            last_status = status

        if status in ('PASS', 'FAIL', 'PARTIAL'):
            return result

        time.sleep(poll_interval)

    print(f'  [ERROR] Timed out after {timeout}s waiting for run {run_id}')
    sys.exit(2)


def main():
    parser = argparse.ArgumentParser(description='PSP Backend E2E Smoke Test')
    parser.add_argument('--project-id', help='Run against a single project (default: all)')
    parser.add_argument('--timeout', type=int, default=900, help='Max wait time in seconds (default: 900)')
    parser.add_argument('--region', default='us-east-1', help='AWS region (default: us-east-1)')
    parser.add_argument('--function-prefix', default='PSP-', help='Lambda function name prefix (default: PSP-)')
    parser.add_argument('--dry-run', action='store_true', help='Validate setup without triggering a run')
    args = parser.parse_args()

    lambda_client = boto3.client('lambda', region_name=args.region)
    prefix = args.function_prefix

    print('=== PSP Backend E2E Smoke Test ===\n')

    # ── Step 0: Validate infrastructure ──────────────────────────────────────
    print('[0/4] Validating infrastructure...')
    required_functions = [
        'trigger-run', 'get-run-status', 'list-findings',
        'get-config', 'aggregate-results',
    ]
    for fn in required_functions:
        try:
            lambda_client.get_function(FunctionName=f'{prefix}{fn}')
            print(f'  ✓ {prefix}{fn}')
        except lambda_client.exceptions.ResourceNotFoundException:
            print(f'  ✗ {prefix}{fn} — NOT FOUND')
            print('\nSmoke test cannot proceed. Deploy the stack first.')
            sys.exit(3)
        except Exception as e:
            print(f'  ✗ {prefix}{fn} — {e}')
            sys.exit(3)

    # ── Step 0b: Read config ─────────────────────────────────────────────────
    config_result = invoke_lambda(lambda_client, f'{prefix}get-config', {})
    if config_result.get('statusCode') == 200:
        print(f'  ✓ Config readable')
    else:
        print(f'  ✗ Config read failed: {config_result}')

    if args.dry_run:
        print('\n[DRY RUN] Infrastructure validated. Exiting without triggering a run.')
        sys.exit(0)

    # ── Step 1: Trigger a run ────────────────────────────────────────────────
    print('\n[1/4] Triggering test run...')
    trigger_payload = {'triggeredBy': 'smoke-test'}
    if args.project_id:
        trigger_payload['projectId'] = args.project_id
        print(f'  Targeting single project: {args.project_id}')

    trigger_result = invoke_lambda(lambda_client, f'{prefix}trigger-run', trigger_payload)

    if trigger_result.get('statusCode') == 429:
        print('  A run is already in progress. Waiting for it to complete...')
        # Try to find the running run via a recent trigger
        print('  [WARN] Cannot determine runId of existing run. Re-run after it completes.')
        sys.exit(2)

    if trigger_result.get('statusCode') != 200:
        print(f'  ✗ Trigger failed: {trigger_result}')
        sys.exit(3)

    run_id = trigger_result['runId']
    project_count = trigger_result.get('projectCount', 0)
    print(f'  ✓ Run triggered: {run_id}')
    print(f'  Projects: {project_count}')

    if project_count == 0:
        print('  No active projects. Check config.json and DynamoDB.')
        sys.exit(1)

    # ── Step 2: Poll until completion ────────────────────────────────────────
    print(f'\n[2/4] Waiting for completion (timeout: {args.timeout}s)...')
    final_result = wait_for_completion(lambda_client, prefix, run_id, args.timeout)

    run = final_result['run']
    project_runs = final_result['projectRuns']
    overall_status = run.get('status')

    print(f'\n  Final status: {overall_status}')
    if run.get('summary'):
        s = run['summary']
        print(f'  Summary: {s.get("passed", 0)} passed, {s.get("failed", 0)} failed, '
              f'{s.get("setupFailures", 0)} setup failures')
    if run.get('avgCoverage') is not None:
        print(f'  Average coverage: {run["avgCoverage"]:.1f}%')

    # ── Step 3: Verify project run results ───────────────────────────────────
    print('\n[3/4] Verifying project run results...')
    checks_passed = 0
    checks_failed = 0

    for pr in project_runs:
        pid = pr.get('projectId', '?')
        pstatus = pr.get('status', 'UNKNOWN')
        coverage = pr.get('coverage')
        symbol = '✓' if pstatus in ('PASS', 'FAIL') else '⚠' if pstatus == 'SETUP_FAILURE' else '?'
        cov_str = f' coverage={coverage:.1f}%' if coverage is not None else ''
        print(f'  {symbol} {pid}: {pstatus}{cov_str}')

        # Verify each project run has required fields
        required_fields = ['projectId', 'runId', 'status']
        missing = [f for f in required_fields if f not in pr]
        if missing:
            print(f'    ✗ Missing fields: {missing}')
            checks_failed += 1
        else:
            checks_passed += 1

    # ── Step 4: Verify findings ──────────────────────────────────────────────
    print('\n[4/4] Checking findings...')
    for pr in project_runs:
        pid = pr.get('projectId', '?')
        findings_result = invoke_lambda(lambda_client, f'{prefix}list-findings', {
            'projectId': pid,
            'runId': run_id,
        })

        if findings_result.get('statusCode') == 200:
            count = findings_result.get('count', 0)
            if count > 0:
                print(f'  {pid}: {count} finding(s)')
                for f in findings_result.get('findings', []):
                    severity = f.get('severity', '?')
                    ftype = f.get('type', '?')
                    title = f.get('title', '?')
                    print(f'    [{severity}] {ftype}: {title}')
            else:
                print(f'  {pid}: no findings')
            checks_passed += 1
        else:
            print(f'  {pid}: ✗ list_findings failed: {findings_result}')
            checks_failed += 1

    # ── Summary ──────────────────────────────────────────────────────────────
    print(f'\n=== Smoke Test Complete ===')
    print(f'Run ID:  {run_id}')
    print(f'Status:  {overall_status}')
    print(f'Checks:  {checks_passed} passed, {checks_failed} failed')

    if checks_failed > 0:
        print('\n[FAIL] Some checks failed.')
        sys.exit(1)

    print('\n[PASS] All checks passed.')
    sys.exit(0)


if __name__ == '__main__':
    main()
