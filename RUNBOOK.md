# Runbook: Project Status Portal

## Quick Reference

- **Dashboard**: https://[cloudfront-domain] (Cognito login required)
- **Logs**: CloudWatch → Log Groups → `/aws/lambda/psp-*`
- **Step Functions**: AWS Console → Step Functions → `PSP-TestRunner`
- **CodeBuild**: AWS Console → CodeBuild → Projects → `psp-test-runner`, `psp-fix-agent`, `psp-complex-fix`
- **DynamoDB**: Tables prefixed `PSP-`
- **Secrets**: Secrets Manager → `psp/github-pat`; SSM → `psp/slack-webhook-url`

---

## Common Scenarios

### Dashboard shows no data / blank table

1. Check Cognito — are you logged in with a valid user?
2. Check browser console for DynamoDB permission errors
3. Verify Cognito Identity Pool is configured correctly in `apps/infra/lib/auth-stack.ts`
4. Check if `PSP-Projects` table has data: `aws dynamodb scan --table-name PSP-Projects --max-items 3`

### Manual trigger does nothing / spinner forever

1. Check `trigger_run` Lambda logs: CloudWatch → `/aws/lambda/psp-trigger-run`
2. Common cause: a run is already `RUNNING` — check `PSP-TestRuns` for a stuck record
3. If stuck run is stale (> `testRunnerTimeout × numProjects + 10 min`), the Lambda auto-marks it `TIMED_OUT` on next trigger
4. Force-clear a stuck run: `aws dynamodb update-item --table-name PSP-TestRuns --key '{"runId":{"S":"<id>"}}' --update-expression 'SET #s = :s' --expression-attribute-names '{"#s":"status"}' --expression-attribute-values '{":s":{"S":"TIMED_OUT"}}'`

### Project shows SETUP_FAILURE

1. Check CodeBuild logs for the failed build (Console → CodeBuild → Build history)
2. Common causes:
   - Expired GitHub PAT → rotate at github.com/settings/tokens, update Secrets Manager
   - Deleted branch → update `branch` in `config.json` via Admin UI
   - Broken `package-lock.json` or `uv.lock` → fix in the target repo
3. PSP auto-disables after 3 consecutive setup failures (`maxConsecutiveSetupFailures: 3` in config)
4. Re-enable via Admin UI → Projects tab → toggle project active

### Tests failing in PSP for a specific project

1. Open dashboard → click project → Findings tab
2. Check if it's a flaky test: re-trigger a single project run via Admin UI
3. If persistent: check CodeBuild logs for that project's build
4. If auto-fixable (CRITICAL/HIGH severity + `highlyUtilized: true`): Fix Agent may already have a draft PR open
5. Check GitHub → Pull Requests for `[PSP Fix]` draft PRs

### Fix Agent created a bad PR

1. Close the draft PR on GitHub
2. The finding remains active — PSP will retry on next run
3. If the fix logic is wrong, check `apps/agents/fix_agent/fix_agent.py`
4. Adjust `autoFixSeverities` or `requireHighlyUtilized` in `config.json` via Admin UI to control when auto-fix triggers

### Coverage dropped unexpectedly

1. PSP shows a `COVERAGE_DROP` finding
2. Check the PR that caused it — were tests removed or was code added without tests?
3. If intentional: update `coverageDropThresholdPercent` for that project in `config.json`
4. If a bug: the Fix Agent will attempt to add tests automatically

### Slack notifications stopped

1. Check `slack_notify` Lambda logs: `/aws/lambda/psp-slack-notify`
2. Verify webhook URL: `aws ssm get-parameter --name psp/slack-webhook-url --with-decryption`
3. Test webhook manually: `curl -X POST -H 'Content-type: application/json' --data '{"text":"test"}' <webhook-url>`
4. If webhook is invalid, create a new one in Slack workspace settings and update SSM

### GitHub PAT expired

1. Symptom: Fix Agent fails with 401, SETUP_FAILURE on private repos
2. Generate new fine-grained PAT at github.com/settings/tokens (scope: `repo`, `pull_requests: write`)
3. Update: `aws secretsmanager put-secret-value --secret-id psp/github-pat --secret-string '{"token":"ghp_..."}'`
4. Trigger a manual run to verify

### EventBridge schedule not firing

1. Check EventBridge → Rules → `psp-daily-check`
2. Verify rule is `ENABLED` and target is the `trigger_run` Lambda
3. Check Lambda resource policy allows EventBridge invocation
4. Manually invoke: `aws lambda invoke --function-name psp-trigger-run --payload '{}' /tmp/out.json`

### Step Functions execution stuck

1. Console → Step Functions → `PSP-TestRunner` → find the stuck execution
2. Check which state it's stuck in (usually a CodeBuild wait loop)
3. If CodeBuild build is still running, wait — CodeBuild has a 15-min timeout per project
4. If execution is truly stuck: stop it manually, then trigger a new run
5. The `trigger_run` Lambda will detect the stale run and allow a new one after the timeout threshold

### CDK deploy failed

```bash
# Check stack status
aws cloudformation describe-stacks --stack-name PSP-Functions

# If stuck in UPDATE_ROLLBACK_FAILED:
aws cloudformation continue-update-rollback --stack-name PSP-Functions

# Rollback to last known good tag
git checkout v1.0.0
cd apps/infra && npx cdk deploy --all --require-approval never
```

### Full rebuild (nuclear option)

```bash
# 1. Tables have RETAIN policy — data is safe
# 2. Destroy broken stacks
cd apps/infra && npx cdk destroy --all

# 3. Redeploy from last good tag
git checkout v1.0.0
cd apps/infra && npx cdk deploy --all

# 4. Tables still exist — Lambda env vars point at same table names
# 5. Verify with a manual run trigger
```

---

## Useful Queries

```bash
# List all projects
aws dynamodb scan --table-name PSP-Projects --projection-expression "projectId,#n,lastRunStatus" \
  --expression-attribute-names '{"#n":"name"}' | jq '.Items'

# Check latest test run
aws dynamodb scan --table-name PSP-TestRuns --max-items 5 \
  --filter-expression "#s <> :done" --expression-attribute-names '{"#s":"status"}' \
  --expression-attribute-values '{":done":{"S":"COMPLETED"}}' | jq '.Items'

# Find active findings for a project
aws dynamodb query --table-name PSP-Findings \
  --key-condition-expression "projectId = :p" \
  --expression-attribute-values '{":p":{"S":"idea-fairy"}}' | jq '.Items'
```
