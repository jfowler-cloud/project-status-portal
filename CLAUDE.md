# Project Status Portal — AI Assistant Context

## Project Overview

Cross-repository CI/CD intelligence dashboard. Monitors a portfolio of projects by running their test suites in CodeBuild, detecting coverage drops and deprecations, and auto-generating draft PRs for critical failures via a Strands Fix Agent.

## Mono-Repo Layout

```
project-status-portal/
├── apps/
│   ├── agents/              # Strands agents (Python, uv)
│   │   ├── fix_agent/       # Analyzes failures, writes fixes, opens GitHub PRs
│   │   ├── complex_fix_agent/  # Opus-powered multi-file fix agent
│   │   ├── deploy_guardian/    # Pre-deploy safety gate (cdk diff analysis)
│   │   ├── deprecation_checker/  # Scans CDK stacks for AWS runtime EOL dates
│   │   ├── shared/          # Pydantic config, DynamoDB helpers, GitHub client
│   │   └── tests/
│   ├── functions/           # Lightweight Lambda handlers (Python, uv)
│   │   ├── trigger_run/     # Starts Step Functions execution
│   │   ├── trigger_complex_fix/  # Starts CodeBuild complex fix run
│   │   ├── write_project_results/
│   │   ├── seed_projects/
│   │   ├── slack_notify/
│   │   ├── update_config/
│   │   ├── aggregate_results/
│   │   ├── get_config/
│   │   ├── get_run_status/
│   │   ├── list_findings/
│   │   ├── manage_project/
│   │   ├── parse_test_results/
│   │   └── tests/
│   ├── infra/               # CDK TypeScript
│   │   └── lib/
│   │       ├── auth-stack.ts
│   │       ├── database-stack.ts
│   │       ├── functions-stack.ts
│   │       ├── storage-stack.ts
│   │       ├── workflow-stack.ts
│   │       ├── codecommit-stack.ts
│   │       ├── pipeline-stack.ts
│   │       └── deploy-stage.ts
│   └── web/                 # React 19 + Vite + Cloudscape
│       ├── src/
│       │   ├── components/  # Dashboard, ProjectDetail, FindingsView, RunHistory, AdminProjects, AuditLog, EmptyState, ComplexFixPanel
│       │   ├── hooks/       # useRunPolling
│       │   ├── utils/       # api.ts, formatters.ts
│       │   ├── config/      # amplify.ts
│       │   └── __tests__/
│       └── e2e/
├── config.json              # PSP config + monitored projects list
├── PROJECT_STANDARDS.md     # Portfolio-wide standards (source of truth)
├── CLAUDE.md                # This file
├── dev.sh                   # Local dev startup
└── README.md
```

## Tech Stack

- **Frontend**: React 19, Vite, AWS Cloudscape, Amplify Authenticator
- **Backend**: Python 3.12+, uv, AWS Lambda, Step Functions, CodeBuild
- **Agents**: Strands SDK (fix agent + deprecation checker run in CodeBuild, not Lambda)
- **AI**: Claude via Amazon Bedrock (Haiku for fix agent, Opus for complex fix)
- **Database**: DynamoDB — Projects, TestRuns, ProjectRuns, Findings, Config
- **Auth**: Cognito User Pool + Identity Pool (admin vs user roles)
- **Infra**: CDK v2 TypeScript
- **Hosting**: S3 + CloudFront

## Frontend UI Patterns

- **CSS Custom Properties**: `:root` variables with `--psp-` prefix, `body.psp-light` overrides for light mode
- **Toast Notifications**: `ToastContext` in App.tsx exposes `toast(type, content)`, renders via Cloudscape Flashbar, auto-dismisses after 5s
- **Keyboard Shortcuts**: Ctrl+K focuses filter inputs, Escape closes split panel/modals
- **Empty States**: `EmptyState` component renders icon + title + description for empty tables
- **Light Mode Toggle**: TopNav button toggles `darkMode`, persisted in localStorage (`psp-darkMode`), applies `psp-light` CSS class + Cloudscape `applyMode`
- **Audit Log**: Admin-only view aggregating recent activity from Projects, TestRuns, and Findings tables with text/entity-type filtering
- **Responsive**: CSS media queries stack columns on mobile (<768px)

## Key Architecture Decisions

- Frontend calls DynamoDB + Lambda directly via Cognito identity pool credentials (no API Gateway)
- Fix Agent and Complex Fix Agent run inside CodeBuild (not Lambda) — no 15-min timeout constraint
- Step Functions fans out CodeBuild test runs in parallel across all monitored projects
- EventBridge schedule triggers daily sweep at `cron(0 9 * * ? *)` — already deployed
- `trigger_run` Lambda prevents concurrent runs: rejects if a run is already RUNNING (unless stale > timeout threshold)
- Deprecation checker uses deterministic regex + date math against AWS Health API — no LLM
- Complex Fix Agent (Opus) can touch unlimited files; regular Fix Agent (Haiku) is capped at 3 files

## DynamoDB Tables

| Table | PK | SK | Notes |
|-------|----|----|-------|
| PSP-Projects | projectId | — | Project config, last run status |
| PSP-TestRuns | runId | — | Overall sweep status |
| PSP-ProjectRuns | runId | projectId | Per-project results per sweep |
| PSP-Findings | projectId | findingId | Active findings (coverage drops, deprecations, failures) |
| PSP-Config | configKey | — | Runtime config (models, thresholds) |

## Monitored Projects (config.json)

idea-fairy, helping-hands, resume-tailor-ai, project-planner-ai, scaffold-ai, project-status-portal (self-monitoring)

## Test Commands

```bash
# Backend (functions)
cd apps/functions && uv run pytest tests/ --cov=. --cov-report=json -q

# Backend (agents)
cd apps/agents && uv run pytest tests/ --cov=. --cov-report=json -q

# Frontend
cd apps/web && npm run test:coverage

# E2E
cd apps/web && npm run test:e2e
```

## Critical Constraints

- Never modify `PSP-Projects` table schema without updating `seed_projects` handler and all DynamoDB queries
- `write_project_results` is idempotent — safe to retry on Step Functions failure
- The portal monitors itself — breaking PSP breaks monitoring of everything else
- GitHub PAT in Secrets Manager (`psp/github-pat`) must have `repo` scope for PR creation
- Slack webhook in SSM Parameter Store (`psp/slack-webhook-url`)
