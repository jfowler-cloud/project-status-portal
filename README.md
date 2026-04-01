# Project Status Portal

Cross-repository CI/CD intelligence dashboard. Monitors a portfolio of projects by running their test suites in CodeBuild, detecting coverage drops and runtime deprecations, and auto-generating draft PRs for critical failures via a Strands Fix Agent. Admin-triggered Complex Fix Agent (Opus) handles multi-file issues like runtime migrations.

## Architecture Overview

See the interactive [Architecture Overview](docs/architecture.html) for a visual summary of agents, functions, infrastructure, and data flow.

![Architecture Overview](docs/images/architecture.png)

## How It Works

1. **EventBridge** (`cron(0 9 * * ? *)`) or **admin button** triggers a Step Functions execution
2. **Step Functions** fans out across all configured projects (Map state, MaxConcurrency: 3)
3. Per project: **CodeBuild Test Runner** clones repo, runs pytest + vitest + playwright
4. **Parse Test Results Lambda** reads JSON artifacts from S3, writes findings to PSP-Findings
5. **Deprecation Checker Lambda** scans CDK source for deprecated runtimes (regex + date math, no LLM)
6. **Write Project Results Lambda** updates PSP-Projects, auto-disables after N consecutive failures
7. If CRITICAL/HIGH findings + `highlyUtilized` + no existing PR: **Fix Agent** (Strands in CodeBuild) writes fix, runs verification, creates draft PR
8. **Aggregate Results Lambda** computes run summary, **Slack Notification Lambda** sends webhook

Admin can also trigger **Complex Fix Agent** (Opus, 60-min timeout, unlimited file writes) for multi-file issues.

## Quick Start

```bash
cd apps/infra && npm install && npx cdk deploy --all   # Deploy
cd ../.. && ./scripts/setup-env.sh                      # Populate frontend env
./dev.sh                                                # Frontend at localhost:3000
```

Create users in Cognito: `users` (read-only), `admins` (write + trigger).

## Screenshots

| Dashboard | Split Panel (Findings) |
|-----------|----------------------|
| ![Dashboard](docs/images/01_dashboard.png) | ![Split Panel](docs/images/02_split_panel.png) |

| Run History | Admin Projects |
|-------------|---------------|
| ![Run History](docs/images/03_run_history.png) | ![Admin Projects](docs/images/04_admin_projects.png) |

## Architecture

```
EventBridge / Admin Button -> trigger_run Lambda -> Step Functions
  |
  +-> Map State (per project, MaxConcurrency: 3)
  |     +-> CodeBuild: Test Runner (clone, deps, pytest + vitest + playwright)
  |     +-> Parallel: Parse Results Lambda + Deprecation Checker Lambda
  |     +-> Write Project Results Lambda
  |     +-> Choice: Fix Agent? (CRITICAL/HIGH + highlyUtilized + no existing PR)
  |           +-> CodeBuild: Fix Agent (Strands, draft PR)
  |
  +-> Aggregate Results Lambda
  +-> Slack Notification Lambda

Frontend (Cloudscape) -> DynamoDB + Lambda (direct SDK via Cognito)
```

No API Gateway. Frontend calls DynamoDB + Lambda directly via Cognito identity pool credentials.

## DynamoDB Tables

| Table | PK | SK | TTL | Removal |
|-------|----|----|-----|---------|
| PSP-Projects | projectId | -- | No | RETAIN |
| PSP-TestRuns | runId (ULID) | -- | No | RETAIN |
| PSP-ProjectRuns | runId | projectId | No | RETAIN |
| PSP-Findings | runId | findingId | 90 days | RETAIN |
| PSP-Config | configId | -- | No | RETAIN |
| PSP-ComplexFixRuns | fixRunId (ULID) | -- | 90 days | RETAIN |

All tables: on-demand billing, PITR enabled, AWS-managed encryption.

## CDK Stacks

| Stack ID | Purpose |
|----------|---------|
| PSP-Auth | Cognito User Pool + Identity Pool + groups |
| PSP-Database | 6 DynamoDB tables |
| PSP-Storage | S3 buckets (artifacts + hosting), CloudFront |
| PSP-Functions | 13 Lambda functions + shared layer |
| PSP-Workflow | Step Functions state machine |

## Lambda Functions (13)

| Function | Triggered By | Purpose |
|----------|-------------|---------|
| trigger_run | Admin / EventBridge | Rate-limit, create TestRun, start SFN |
| trigger_complex_fix | Admin | Validate, start CodeBuild complex fix |
| parse_test_results | Step Functions | Read CodeBuild JSON artifacts, write findings |
| write_project_results | Step Functions | Update PSP-Projects, auto-disable on N failures |
| aggregate_results | Step Functions | Compute final run summary |
| get_run_status | Frontend | Poll run + project statuses |
| list_findings | Frontend | Query findings by run or project |
| seed_projects | CDK custom resource | Seed config.json to DynamoDB |
| manage_project | Admin UI | Project CRUD |
| get_config | Admin UI | Read runtime config |
| update_config | Admin UI | Write runtime config |
| slack_notify | Step Functions | Block Kit webhook on completion |
| deploy_pipelines | Admin UI | Trigger CodeBuild for cross-account pipeline deploy |

## Agents

| Agent | Runtime | Model | Trigger | Duration |
|-------|---------|-------|---------|----------|
| Test Runner | CodeBuild | N/A | Step Functions | ~2-8 min |
| Deprecation Checker | Lambda | N/A (regex) | Step Functions | ~3-8s |
| Fix Agent | CodeBuild + Strands | Haiku/Sonnet/Opus (tier) | Step Functions (conditional) | ~1-3 min |
| Complex Fix Agent | CodeBuild + Strands | Opus (always) | Admin | ~10-45 min |
| Deploy Guardian | CodeBuild + Strands | Opus (always) | CDK Pipeline gate | ~2-5 min |

**Fix Agent tools:** `read_failing_test`, `read_source_file`, `write_fix` (3-write limit, path allowlist `apps/`, denylist `.github/` etc.), `run_verification_test`, `create_github_pr` (draft only)

**Complex Fix Agent:** Same tools but no write limit, plus `run_full_test_suite`, `run_health_check`, `read_test_output`, `get_coverage_diff`, `write_test`. 60-min CodeBuild ceiling.

**Deploy Guardian:** Runs `cdk diff`, analyzes for dangerous changes (data loss, cost spikes, security regressions), writes verdict to SSM `/psp/guardian/{projectId}/verdict`. Auto-approver Lambda handles conditional human approval.

## Frontend Views

| View | Who | Key Patterns |
|------|-----|-------------|
| Projects Dashboard | All | `Table` + `useCollection`, `SplitPanel` (side), 10s polling |
| Project Detail | All | `Tabs` (findings/history/coverage), severity badges |
| Run History | All | `Table`, drill-down |
| Findings | All | `PropertyFilter`, PR links |
| Admin | Admins | Project CRUD, CodeCommit pipelines, settings |
| Audit Log | Admins | Unified timeline of projects, runs, findings |

## Monitored Projects

idea-fairy, helping-hands, resume-tailor-ai, project-planner-ai, scaffold-ai, project-status-portal (self-monitoring). Configured in `config.json`.

## Deployment Tiers

| Tier | Fix Agent Model | Complex Fix | Est. Cost |
|------|----------------|-------------|-----------|
| testing | Haiku 4.5 | Opus 4.5 | ~$3-6/mo |
| optimized | Sonnet 4.5 | Opus 4.5 | ~$5-10/mo |
| premium | Opus 4.5 | Opus 4.5 | ~$10-20/mo |

Set via `deploymentTier` in `config.json`.

## Testing

```bash
cd apps/functions && uv run pytest tests/ --cov=. -v   # 67 tests, 99%
cd apps/agents && uv run pytest tests/ --cov=. -v      # 54 tests, 99%
cd apps/web && npm run test:coverage                    # 221 tests, 97%
cd apps/infra && npm test                               # 44 CDK assertion tests
cd apps/web && npm run test:e2e                         # 10 Playwright specs
```

## Deployment

```bash
# Dev account
cd apps/infra && npx cdk deploy --all

# Prod pipelines
AWS_PROFILE=cdk-deploy-prod npx cdk deploy --all --require-approval never \
  --app "npx ts-node bin/pipeline.ts" -c testDevAccountId=<DEV_ACCOUNT_ID>

# Frontend
./deploy-frontend.sh
```

## Key Design Decisions

- **CodeBuild for test execution** -- needs git, full toolchain, >15 min timeout (Lambda can't)
- **Step Functions as orchestrator** -- fan-out/parallel/conditional are native SFN, not AI tasks
- **Fix Agent in CodeBuild** -- needs cloned repo, full deps, subprocess for verification tests
- **Deprecation checker is plain Lambda** -- deterministic regex + date math, no LLM
- **All auto-generated PRs are drafts** -- human review required
- **Coverage drop is relative** -- compared to previous COMPLETED run, not a fixed threshold
- **Self-monitoring** -- PSP monitors itself; breaking PSP breaks monitoring of everything
- **Auto-disable** -- N consecutive `SETUP_FAILED` runs disables a project (configurable, default 3)

## Secrets

| Secret | Store | Path |
|--------|-------|------|
| GitHub PAT | Secrets Manager | `psp/github-pat` (needs `repo` scope) |
| Slack webhook | SSM Parameter Store | `psp/slack-webhook-url` |

## UI Formatting Note

This project is a CI/CD dashboard (not a chat application). UI polish includes CSS custom properties (`:root` dark/light color palette with `psp-` prefix), notification toasts (Flashbar with auto-dismiss), keyboard shortcuts (Ctrl+K focus filter, Esc close split panel), empty state illustrations, responsive media queries, light mode Authenticator/TopNavigation polish, and an admin audit log view. Chat session persistence and markdown rendering from [recon-ai](https://github.com/jfowler-cloud/recon-ai) are not applicable (no chat interface).

## PSP Integration

This project monitors itself. `config.json` contains test commands for PSP's CodeBuild runner.

See also: [PROJECT_STANDARDS.md](PROJECT_STANDARDS.md) (portfolio-wide standards), [BEST_PRACTICES.md](BEST_PRACTICES.md) (hard-won lessons and implementation recipes), [GAP_ANALYSIS.md](GAP_ANALYSIS.md) (coverage roadmap), [CLAUDE.md](CLAUDE.md) (detailed AI assistant context).

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
