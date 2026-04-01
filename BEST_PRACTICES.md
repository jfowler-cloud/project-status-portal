# Portfolio Best Practices

> Hard-won lessons from building and iterating on 8 portfolio projects. Use alongside [PROJECT_STANDARDS.md](PROJECT_STANDARDS.md) which defines the foundational requirements. This document captures the *why* and *how* — patterns that worked, gotchas to avoid, and implementation recipes.

---

## 1. Security

### IAM & Access Control
- **No API Gateway** — frontend calls DynamoDB + Lambda directly via Cognito identity pool temporary credentials. Eliminates an entire service layer, reduces cost, simplifies IAM
- **Identity pool role mapping** — Rules-based mapping from `cognito:groups` claim to IAM roles. Never use a single authenticated role with frontend route guards as sole protection
- **User-scoped DynamoDB** — `${cognito-identity.amazonaws.com:sub}` in IAM condition (`LeadingKeys`) prevents users from reading other users' data
- **Separate Lambda execution roles** — shared layer role vs agents layer role vs CodeBuild role. Never wildcard actions
- **Cross-region Bedrock** — IAM policy includes `us-east-1`, `us-east-2`, `us-west-2` for inference profile routing and throttle resilience

### Secrets
- **GitHub PAT** in Secrets Manager (`psp/github-pat`) — fine-grained token, `repo` scope only, 90-day rotation
- **Slack webhook** in SSM Parameter Store — not rotated automatically yet, but SSM is cheaper than Secrets Manager for non-rotating values
- **No secrets in code** — pre-commit hooks (`detect-aws-credentials`, `detect-private-key`) catch accidental commits
- **No hardcoded account IDs** — use `cdk.Stack.of(this).account` in CDK

### Rate Limiting & Idempotency
- **DynamoDB conditional writes** — `attribute_not_exists(enrichedAt)` prevents double-enrichment on Step Functions retries. This is the most important pattern for Lambda+SFN architectures
- **Concurrent run prevention** — query GSI (e.g., ProjectStatusIndex with `status=RUNNING`) before starting new work. Stale run detection: auto-expire if running longer than `timeout × numProjects + buffer`
- **Bedrock adaptive retry** — 3 attempts with exponential backoff on `ThrottlingException` and `ServiceUnavailableException`. Handle in agent code, not SFN (avoids restarting expensive CodeBuild builds)

---

## 2. DynamoDB

### Schema Design
- **`priorityScore` is NOT a GSI sort key** — every re-ranking updates the score on every item, requiring delete+reinsert on the GSI. Fetch by StatusIndex, sort client-side with Cloudscape `useCollection`. This was a key lesson from Idea Fairy
- **ULID for sortable IDs** — time-sortable, unique, can `Query` with `ScanIndexForward=false` + `Limit=N` for "most recent N" without a separate GSI
- **GSI naming** — `<Purpose>Index` (SubmitterIndex, StatusIndex, ProjectIndex, ProjectStatusIndex). Always specify projection (KEYS_ONLY or specific attributes when possible)
- **Timestamps** — milliseconds since epoch (`int(time.time() * 1000)`) for DynamoDB. Frontend converts: `new Date(ts < 1e12 ? ts * 1000 : ts)` handles both seconds and milliseconds safely
- **TTL** — epoch seconds (not milliseconds). Set on ephemeral data: sessions (90 days), scoring history (90 days), documents (180 days), fix runs (90 days)

### Access Patterns
- **Scan is OK for small tables** — PSP-Projects has tens of items; a Scan on page load is cheaper than maintaining a GSI
- **Batch operations** — `batch_writer()` for bulk deletes (session cleanup), `ThreadPoolExecutor` for parallel `UpdateItem` (score updates — `BatchWriteItem` doesn't support attribute updates)
- **DynamoDB Streams** — `NEW_AND_OLD_IMAGES` for notification triggers. Filter in Lambda handler, not at stream level (DynamoDB Streams don't support field-level filter patterns)

### Moto Limitations
- **`ConditionalCheckFailedException`** — moto doesn't fully enforce condition expressions in all cases. Accept ~5% coverage gap on catch blocks. Test that the handler *uses* conditions rather than simulating race conditions

---

## 3. CDK Infrastructure

### Data Protection
- **`RemovalPolicy.RETAIN`** — mandatory for all DynamoDB tables, Cognito user pools, S3 buckets with user data. The default DESTROY will delete your data on `cdk destroy`
- **PITR on all tables** — Point-in-Time Recovery enabled for all DynamoDB tables. Recovery RTO ~30 min, RPO = seconds
- **S3 versioning** — enabled on upload/artifact buckets. Noncurrent version lifecycle: uploads 30 days, vectors 7 days

### Lambda Best Practices
- **ARM_64 (Graviton)** — ~20% cost savings. Standard for all new Lambdas. Declare `Architecture.ARM_64` explicitly
- **Python 3.13** — standard across portfolio. `PythonLayerVersion` requires Docker at deploy time
- **Memory sizing** — 256 MB for lightweight handlers, 512 MB for agents. Monitor P99 via CloudWatch and adjust
- **Timeout budget** — set Lambda timeout to 80% of SFN task timeout to allow graceful failure
- **Layers** — shared layer (pydantic-settings, powertools, xray-sdk) + agents layer (strands-agents). boto3 is provided by Lambda runtime — never include it in layers

### Cost Controls
- **Budget alarm** — every stack includes `$25/mo` budget with 80% threshold via SNS
- **Resource tags** — `Project`, `Environment`, `ManagedBy`, `CostCenter` on all resources
- **On-demand DynamoDB** — default for unpredictable workloads. Switch to provisioned only for stable, high-throughput tables
- **CodeBuild concurrency** — `MaxConcurrency: 3` in Step Functions Map state to control parallel build costs

### CloudFront & Hosting
- **Security headers** — ResponseHeadersPolicy with HSTS, X-Content-Type-Options, X-Frame-Options, XSS-Protection
- **S3 OAC** — Origin Access Control, not legacy OAI. No public bucket access
- **Cache invalidation** — `/*` path on every deploy via `deploy-frontend.sh`

---

## 4. Agents

### Strands SDK Patterns
- **Tools return structured data** — JSON-serializable dicts, not prose. Agent parses and acts on structured output
- **`@tool` decorator** — every Python function becomes an agent tool. Keep tools focused: one action per tool
- **Idempotent save tools** — `save_enriched_bug`, `save_enriched_idea` use `attribute_not_exists` conditions. Safe to retry
- **Tool safety** — path denylist on write tools (`.github/`, `.env`, `Dockerfile`, `*.sh`, `secrets.json`). Write count limits for standard fix agents (3 max)

### Model Selection
- **Tier-based** — testing (Haiku, ~$0.02/call), optimized (Sonnet, ~$0.40/call), premium (Opus, ~$2/call)
- **Enrichment uses Haiku** — fast (<15s), good enough for structured extraction
- **Fix agents use Opus** — complex reasoning over codebases requires the strongest model
- **System prompts in code** — stored in `agent.py`, versioned with the codebase. Not in config (prompts are tightly coupled to tool definitions)

### CodeBuild Agents
- **Why CodeBuild, not Lambda** — needs git, full toolchain, >15 min timeout, subprocess for test execution, Playwright browsers (~200MB)
- **Buildspec pattern** — install phase: Python + uv; pre_build: clone target repo + install deps; build: run agent; post_build: log exit code
- **Dual-source** — GitHub (PAT from Secrets Manager) or CodeCommit (STS AssumeRole for cross-account). Environment variable `SOURCE_TYPE` selects the path
- **60-minute ceiling** — CodeBuild timeout for complex fixes. If agent hasn't finished, build fails and status is set to `TIMED_OUT`

### Session & State
- **Fire-and-poll** — frontend starts SFN/CodeBuild execution, polls for status every 2-10 seconds. Better UX than blocking or WebSockets
- **Chat sessions** — DynamoDB stores sessions (userId PK, sessionId SK) + messages (sessionId PK, messageId SK). TTL for auto-cleanup
- **Output capture** — `_collected_output` list for chart/diagram data from agent tools, returned as `outputData` field to frontend

---

## 5. Frontend

### Architecture
- **React 19 + Vite 7 + Cloudscape** — standard for all internal tools
- **No API Gateway** — direct AWS SDK calls via Cognito identity pool credentials
- **Environment variables** — `VITE_` prefix, populated from CDK outputs via `scripts/setup-env.sh`. Never hardcode
- **Amplify config** — centralized in `apps/web/src/config/amplify.ts` with `awsConfig` (region, tables, functions) and `amplifyConfig` (Cognito)

### Dark Mode & Theme
- **Dark mode default** — localStorage key: `{prefix}-darkMode`. Apply via `applyMode(darkMode ? Mode.Dark : Mode.Light)` + body class toggle
- **Red accent** — `#e8001c` primary. Full Cloudscape color scale override in `index.css` (`--color-primary-*` variables)
- **CSS custom properties** — `:root` for dark defaults, `body.{prefix}-light` for light overrides. Use project prefix (`--bt-`, `--psp-`, `--if-`, etc.)
- **Smooth transitions** — `.theme-transitioning` class during toggle with 300ms CSS transition

### UI Polish (standard on all projects)
- **Toast notifications** — Flashbar-based via React Context (`useToast()`), auto-dismiss 5 seconds
- **Keyboard shortcuts** — `Ctrl+K` / `Cmd+K` focus filter inputs, `Escape` close split panel/modal
- **Empty states** — `.empty-state` component with icon + title + description for all table views
- **Responsive** — `@media (max-width: 768px)` stack columns, hide sidebars. `@media (max-width: 480px)` shrink titles
- **Light mode Authenticator** — override `[data-amplify-authenticator]` CSS vars per body class
- **Light mode TopNavigation** — override Cloudscape internal CSS vars for white background + dark text

### Component Patterns
- **Table + useCollection** — always use `useCollection` hook for client-side sorting/filtering/pagination
- **SplitPanel (side)** — detail view slides in on row selection. Escape closes
- **Markdown rendering** — `react-markdown` + `remark-gfm` with `.chat-markdown` CSS class for tables, code blocks, lists
- **Streaming chat** — `BedrockRuntimeClient` + `InvokeModelWithResponseStreamCommand` for real-time AI refinement
- **Polling hooks** — `useRunPolling`, `useChatPolling` with configurable interval, visibility change listener to pause when tab hidden

---

## 6. Observability

### Lambda Powertools (mandatory on every handler)
```python
from aws_lambda_powertools import Logger, Tracer, Metrics

logger = Logger(service="bug-tracker-ai")
tracer = Tracer(service="bug-tracker-ai")
metrics = Metrics(namespace="BugTrackerAI")

@tracer.capture_lambda_handler
@logger.inject_lambda_context
@metrics.log_metrics
def handler(event, context):
    ...
```

### CloudWatch Alarms (CDK)
- **Lambda error rate** — >5% over 5-minute window
- **Lambda P99 duration** — >80% of timeout
- **DynamoDB throttles** — >0 over 1 minute (on-demand should never throttle)
- **Step Functions failures** — >0
- **All alarms** → SNS topic → Slack webhook

### X-Ray Tracing
- Enabled on all Lambda handlers via Powertools `@tracer.capture_lambda_handler`
- Enabled on Step Functions state machines (`tracingEnabled: true`)
- Service map shows cross-function call paths and latency bottlenecks

---

## 7. Testing

### Coverage Targets
| Layer | Tool | Target | Mock Strategy |
|-------|------|--------|---------------|
| Functions | pytest + moto | 95%+ lines | `@mock_aws`, `monkeypatch.setenv` |
| Agents | pytest + moto | 95%+ lines | `@mock_aws`, mock Bedrock calls |
| Frontend | Vitest | 95/90/90/95 (lines/branches/functions/statements) | Mock Cloudscape components + API stubs |
| E2E | Playwright | Major user flows + screenshots | Auth stubs, Bedrock stubs, seed data |
| CDK | Jest | All stacks asserted | `Template.fromStack()` assertions + snapshots |

### Testing Patterns
- **All tests mock AWS** — `moto` for DynamoDB/S3/SES/SSM, `unittest.mock` for Bedrock/Lambda/SFN. No live AWS in CI
- **CDK snapshot stability** — use `stripAssetHashes()` JSON replacer for deterministic snapshots
- **CDK context** — include `'aws:cdk:bundling-stacks': []` to skip Docker bundling in CI
- **E2E screenshots** — dedicated `e2e/screenshots.spec.ts` generates `docs/images/` for README
- **Accessibility** — `@axe-core/playwright` for WCAG 2.0 AA checks in E2E
- **Vitest mock hoisting** — `vi.mock()` factories can't reference outer scope variables; inline all mock factories

### Gotchas
- **moto `ConditionalCheckFailedException`** — doesn't fully enforce; test that handler *uses* conditions, not that mock *rejects*
- **Playwright `baseURL`** — requires production build (`npm run build:e2e`), not dev server
- **jsdom limitations** — React Flow canvas, Recharts event handlers, `scrollIntoView` need manual mocks in setup.ts

---

## 8. CI/CD

### GitHub Actions (5-job pipeline)
```
frontend → Node 22, npm ci, tsc --noEmit, vitest --coverage
backend  → uv, ruff check, pytest (functions)
agents   → uv, ruff check, pytest (agents)
infra    → Node 22, cdk synth, Jest
security → npm audit, pip-audit, CodeQL (JS + Python)
```

### Pre-Commit Hooks
- `detect-aws-credentials` — blocks secrets in commits
- `detect-private-key` — blocks private keys
- `trailing-whitespace` — clean formatting
- `check-merge-conflicts` — prevents partial merges
- `ruff` — Python linting (line-length=120, target py313)
- `ruff-format` — Python auto-formatting

### Dependabot
- Weekly updates for npm, pip, GitHub Actions
- Max 5 PRs per ecosystem
- Auto-rebase enabled

### CodeCommit Pipeline (production)
```
Source → Synth → Tests → DeployGuardian → [ManualApproval] → Deploy → DeployFrontend
```
- **Deploy Guardian** — Strands agent runs `cdk diff`, analyzes for data loss, cost spikes, security regressions
- **Auto-approver** — Lambda triggered by EventBridge on ManualApproval STARTED. APPROVE → auto-approves; REJECT → Slack notification
- **selfMutation: false** — pipeline lives in PSP repo, not each project. Self-mutate would run `cdk synth` inside the project repo which doesn't contain the pipeline stack

---

## 9. Deployment

### Local Development
```bash
docker-compose up -d                     # LocalStack (DynamoDB, S3, SES, SSM)
./scripts/localstack-init/setup.sh       # Create tables + seed data
./dev.sh                                 # Frontend on :3000
```
Alternative for Bedrock access: deploy testing tier and develop against live AWS.

### Frontend Deploy Pattern
```bash
# deploy-frontend.sh:
# 1. Extract bucket + distribution from CloudFormation outputs
# 2. cd apps/web && npm ci && npm run build
# 3. aws s3 sync dist/ s3://<bucket> --delete
# 4. aws cloudfront create-invalidation --distribution-id <id> --paths "/*"
```

### CDK Deploy
- **Deploy order** — database → functions → workflows (CDK dependency-ordered)
- **Docker required** — `PythonLayerVersion` bundles at deploy time
- **`--require-approval never`** — in CD pipelines only; approval gates happen earlier (Deploy Guardian)
- **Context variables** — `deploymentTier`, `codecommitRoleArn`, `prodAccountId`, `testDevAccountId`

---

## 10. Hard-Won Lessons

### What Works
1. **Two-account setup** — testing account isolated from production prevents CodeBuild from breaking prod
2. **Fire-and-poll for agents** — frontend doesn't wait for LLM reasoning; better UX than blocking
3. **Importance-weighted search** — README/config files get score boost → better relevance than pure vector similarity
4. **Idempotent Lambda writes** — DynamoDB conditions prevent silent duplicate errors in retried executions
5. **Powertools from day one** — observability catches issues automatically; never retrofit
6. **Dark mode default + red accent** — cohesive portfolio identity; users expect dark
7. **Graviton ARM_64** — 20% cost savings, now standard
8. **PSP auto-monitoring** — detecting failures, coverage drops, deprecations automatically prevents drift
9. **Architecture diagrams as code** — HTML pages → Playwright screenshots → README PNGs. Always up to date

### What We'd Do Differently
1. **Vitest over Jest** from the start — better TypeScript support
2. **pnpm over npm** — faster installs, stricter dependency isolation
3. **Structured JSON logging from day one** — Log Insights queries are much easier than parsing text
4. **E2E screenshot generation earlier** — catches UI regressions sooner

### Gotchas to Avoid
1. **DynamoDB GSI sort keys for mutable fields** — every update requires delete+reinsert on the GSI
2. **CodeBuild 15-min Lambda timeout** — agents that need repos or long-running tests must use CodeBuild
3. **Cognito group ≠ automatic permissions** — IAM role policy required, group alone does nothing
4. **Lambda layer Docker dependency** — CDK `PythonLayerVersion` fails in CI without Docker
5. **S3 bucket names globally unique** — use account ID suffix pattern
6. **npm audit false positives** — transitive dev-dep vulns (minimatch, rollup) are not exploitable; use `continue-on-error`
7. **`selfMutation: false` for cross-repo pipelines** — self-mutate runs `cdk synth` inside the project repo which doesn't contain the pipeline stack
8. **Three CDK context vars required for CodeCommit pipelines** — `codecommitRoleArn`, `prodAccountId`, `testDevAccountId`. Missing any = silent failure

---

## Cross-Reference

- **[PROJECT_STANDARDS.md](PROJECT_STANDARDS.md)** — foundational requirements (structure, naming, config, thresholds)
- **[CLAUDE.md](CLAUDE.md)** — AI assistant context for this project
- **[claude-bootstrap](https://github.com/jfowler-cloud/claude-bootstrap)** — Claude Code settings, hooks, skills, CLAUDE.md template
- **[GAP_ANALYSIS.md](GAP_ANALYSIS.md)** — test coverage roadmap
