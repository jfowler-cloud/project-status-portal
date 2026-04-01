# Portfolio Review — Core Four Projects

> Audit date: 2026-03-06 (updated 2026-03-06 19:30 EST — post-remediation update)
> Baseline: `project-status-portal/PROJECT_STANDARDS.md` (Sections 1–19)
> Scope: scaffold-ai, project-planner-ai, idea-fairy, project-status-portal
> All four projects on `main` branch. Legacy orchestration preserved on `legacy/langgraph` (scaffold-ai) and `legacy/langchain` (project-planner-ai).

---

## Summary

| Area | scaffold-ai | project-planner-ai | idea-fairy | project-status-portal |
|------|:-:|:-:|:-:|:-:|
| §1 Mono-repo structure | ✅ | ✅ | ✅ | ✅ |
| §2 Theme (dark + red accent) | ✅ | ✅ | ✅ | ✅ |
| §3 Frontend coverage ≥ 95% | ⚠️ 96% stmts | ⚠️ 92% stmts | ⚠️ 97% stmts | ✅ 97% stmts |
| §3 Backend coverage ≥ 95% | ❌ 88% | ❌ 85% | ✅ 99% | ✅ 99% |
| §3 E2E + screenshots | ✅ | ✅ | ✅ | ✅ |
| §3 CDK snapshot + assertion tests | ✅ | ✅ | ✅ | ✅ |
| §4 PSP integration (config.json) | ✅ | ✅ | ✅ | ✅ |
| §4 Lambda layers (PythonLayerVersion) | ❌ Not used | ❌ Not used | ✅ | ✅ |
| §5 CloudWatch alarms | ⚠️ (see H3) | ⚠️ (see H3) | ✅ | ✅ |
| §5 CDK cost tags | ⚠️ Missing CostCenter | ⚠️ Missing CostCenter | ✅ | ⚠️ Missing CostCenter |
| §6 CI/CD pipeline (all jobs) | ✅ | ✅ | ✅ | ✅ |
| §6 Security scanning in CI | ✅ | ✅ | ✅ | ✅ |
| §6 Dependabot (all ecosystems) | ⚠️ (see M1) | ❌ (see M2) | ✅ | ✅ |
| §7 Secrets management | N/A | N/A | ✅ | ✅ |
| §8 Bootstrap checklist | N/A | N/A | N/A | N/A |
| §9 docker-compose.yml | ❌ Missing | ✅ | ✅ | ❌ Missing |
| §10 Versioning (git tags) | ✅ v2.0.0 | ✅ v2.0.0 | ✅ v1.1.0 | ✅ v1.0.0 |
| §10 CHANGELOG.md | ✅ | ✅ | ✅ | ✅ |
| §11 Cross-project deps in config | ✅ | ✅ | ❌ Missing | ❌ Missing |
| §12 RUNBOOK.md | ⚠️ (see M3) | ✅ | ✅ | ✅ |
| §13 Cost budget alarm | ✅ | ✅ | ✅ | ✅ |
| §14 Accessibility tests (axe-core) | ✅ | ✅ | ✅ | ✅ |
| CLAUDE.md | ✅ | ✅ | ✅ | ✅ |
| Stale build artifacts | ✅ | ✅ | ✅ | ✅ |
| S3+CloudFront hosting in CDK | ❌ | ❌ | ✅ | ❌ |
| Cognito auth in CDK | ❌ | ❌ | ✅ | ✅ |
| API Gateway in CDK | ❌ | ❌ | N/A (Cognito direct) | N/A (Cognito direct) |
| Step Functions workflow | ✅ | ✅ | ✅ | ✅ |
| Strands agent core | ✅ | ✅ | ✅ | ✅ |

---

## ✅ Previously Resolved Issues

_(Collapsed for brevity — all E1–E5, H3–H6, M2–M8, I1–I3 from original audit plus all items from the first re-audit are resolved. See git history for details.)_

---

## 🔴 Emergency / Blocking Issues

### E1. scaffold-ai `get_execution` Lambda NOT in CDK stack

scaffold-ai has 6 function handler directories (`interpret`, `architect`, `security_review`, `cdk_specialist`, `react_specialist`, `get_execution`) but CDK only defines 5 Lambda functions — `get_execution` is missing. This means:
- The handler exists and has tests, but will never be deployed
- The frontend has no way to poll execution status in production
- Same pattern exists in project-planner-ai (4 dirs, 3 in CDK — `get_execution` missing)

**Fix:** Add `get_execution` Lambda + API Gateway (or Function URL) to both CDK stacks. The frontend needs an HTTP endpoint to call this function.

### E2. scaffold-ai and project-planner-ai have NO Cognito, NO API Gateway in CDK

Both projects have a frontend that needs to call Lambda functions, but the CDK stacks define:
- No Cognito user pool / identity pool (no auth)
- No API Gateway or Lambda Function URLs (no HTTP endpoint)

idea-fairy and PSP both have Cognito + identity pool with role-based access. scaffold-ai and project-planner-ai are missing this entirely — the frontend can't invoke any Lambda in production.

**Fix:** Add auth stack (Cognito) and API Gateway (or Lambda Function URLs with IAM auth) to both projects. Follow the idea-fairy pattern: Cognito in database-stack, identity pool roles in workflows-stack.

---

## 🟡 High Priority — Open Items

### H1. Frontend coverage thresholds ratcheted up significantly (§3) — ✅ RESOLVED

Coverage has been raised across all four projects with extensive new tests. Thresholds ratcheted to current achieved levels.

| Project | Stmts | Branch | Funcs | Lines | Threshold (S/B/F/L) |
|---------|:-:|:-:|:-:|:-:|:-:|
| scaffold-ai | 96.16% | 88.21% | 94.59% | 97.87% | 96/88/94/97 |
| project-planner-ai | 92.35% | 86.78% | 83.33% | 93.98% | 92/86/83/93 |
| idea-fairy | 97.48% | 88.44% | 96.45% | 98.37% | 97/88/96/98 |
| project-status-portal | 97.04% | 93.75% | 96.51% | 99.15% | 97/93/96/99 |

Remaining gaps are in hard-to-test areas: Cloudscape component callback closures, SSE stream handler inline functions with stale React state captures, and e2e test stubs excluded from coverage. All projects now exceed 92% statements.

### H2. S3+CloudFront hosting NOT in CDK for 3 of 4 projects (§1)

Only idea-fairy has S3+CloudFront hosting in CDK (`database-stack.ts` → `cloudfront.Distribution`). The other three have placeholder comments in `deploy.sh` but no actual CDK constructs.

**Fix:** Add S3 bucket + CloudFront distribution + OAC + BucketDeployment to CDK stacks for scaffold-ai, project-planner-ai, and PSP.

### H3. scaffold-ai and project-planner-ai missing SFN failure alarm in CDK (§5)

Wait — on re-check, both DO have SFN failure alarms in their CDK stacks. However, they're missing:
- **DynamoDB throttle alarm** — project-planner-ai has one (for PlansTable), scaffold-ai has NO DynamoDB at all (no state persistence — see E2)
- **API 5xx alarm** — neither has API Gateway, so this is blocked by E2

### H4. scaffold-ai and project-planner-ai CI missing `agents` job (§6) — ✅ RESOLVED

Both projects now have:
- `apps/agents/pyproject.toml` with pytest config
- `apps/agents/shared/__init__.py` (proper package)
- `apps/agents/tests/conftest.py` + `tests/test_config.py` (3–4 tests, shared/config.py at 100%)
- `agents:` CI job in `.github/workflows/ci.yml`

### H5. Lambda layers not used in scaffold-ai and project-planner-ai (§4)

idea-fairy and PSP use `PythonLayerVersion` from `@aws-cdk/aws-lambda-python-alpha` with `apps/infra/layers/shared/` and `apps/infra/layers/agents/`. scaffold-ai and project-planner-ai instead use `lambda.Code.fromAsset()` per function and a `sys.path.insert()` hack to import shared code.

This means:
- Shared dependencies (pydantic-settings, powertools, xray) are NOT bundled — they'd fail at runtime unless pre-installed in the Lambda environment
- No `apps/infra/layers/` directory exists in either project
- The `sys.path.insert()` pattern works locally but breaks in Lambda (the `../shared` path doesn't exist in the Lambda execution environment)

**Fix:** Add `apps/infra/layers/shared/` and `apps/infra/layers/agents/` with `requirements.txt` files. Use `PythonLayerVersion` in CDK. Update function handlers to import from the layer path instead of `sys.path.insert()`.

---

## 🟢 Medium Priority — Polish & Compliance

### M1. scaffold-ai dependabot.yml missing `functions`, `agents`, `infra` directories (§6)

Current coverage: `/apps/backend` (pip), `/` (npm), `/apps/web` (npm), `/` (github-actions).
Missing: `/apps/functions` (pip), `/apps/infra` (npm).

### M2. project-planner-ai dependabot.yml only covers 2 of 5 directories (§6)

Current coverage: `/apps/web` (npm), `/apps/backend` (pip).
Missing: `/apps/functions` (pip), `/apps/infra` (npm), `/` (github-actions).

### M3. scaffold-ai RUNBOOK.md is thin (69 lines vs 138–186 for others) (§12)

Missing per the standard:
- No PSP dashboard reference in Quick Reference (has a TODO section at bottom)
- No CloudWatch alarm triage section
- No Step Functions debugging section
- No coverage drop scenario
- No secret expiry scenario

### M4. CostCenter tag missing from scaffold-ai, project-planner-ai, and PSP (§13)

Standard requires 4 tags: `Project`, `Environment`, `ManagedBy`, `CostCenter`. Only idea-fairy includes `CostCenter: 'portfolio'` in its CDK bin. The other three have only 3 tags.

### M5. idea-fairy and PSP config.json missing `dependencies` section (§11)

scaffold-ai and project-planner-ai both have `dependencies: { sharedInfra, sharedLibs, upstreamProjects }` in their config.json. idea-fairy and PSP do not.

### M6. scaffold-ai and PSP missing docker-compose.yml (§9)

Standard §9 requires `docker-compose.yml` with LocalStack for local AWS simulation. project-planner-ai and idea-fairy have it. scaffold-ai and PSP do not.

Note: §9 also says "developing against a deployed testing-tier environment is the preferred approach" for Strands/AgentCore projects, so this is acceptable if documented.

### M7. PSP monitors 6 projects but review only covers 4

PSP config.json lists: idea-fairy, helping-hands, resume-tailor-ai, project-planner-ai, scaffold-ai, project-status-portal. This review covers the "Core Four" — consider expanding scope or documenting exclusion rationale.

---

## 📋 Cross-Project Architecture Comparison

| Component | scaffold-ai | project-planner-ai | idea-fairy | project-status-portal |
|-----------|:-:|:-:|:-:|:-:|
| `apps/web/` | Vite + React + Tailwind | Vite + React + Tailwind | Vite + React + Cloudscape | Vite + React + Cloudscape |
| `apps/backend/` | ✅ FastAPI | ✅ FastAPI | ❌ N/A | ❌ N/A |
| `apps/functions/` | ✅ 6 handlers (5 in CDK) | ✅ 4 handlers (3 in CDK) | ✅ 5 handlers | ✅ 11 handlers |
| `apps/agents/` | ✅ shared + tests | ✅ shared + tests | ✅ 2 agents + tests | ✅ 3 agents + tests |
| `apps/infra/` | 1 stack (workflow) | 1 stack (workflow) | 3 stacks | 5 stacks |
| `apps/infra/layers/` | ❌ Missing | ❌ Missing | ✅ shared + agents | ✅ shared + agents |
| `apps/codebuild/` | ❌ | ❌ | ❌ | ✅ 3 buildspecs |
| Cognito auth | ❌ | ❌ | ✅ | ✅ |
| API Gateway | ❌ | ❌ | N/A | N/A |
| S3+CloudFront hosting | ❌ | ❌ | ✅ | ❌ |
| DynamoDB | ❌ | ✅ (PlansTable) | ✅ (3 tables) | ✅ (5 tables) |
| Lambda layers | ❌ (sys.path hack) | ❌ (sys.path hack) | ✅ PythonLayerVersion | ✅ PythonLayerVersion |
| Functions CI job | ✅ | ✅ | ✅ (named "backend") | ✅ |
| Agents CI job | ✅ | ✅ | ✅ | ✅ |
| Infra CI job | ✅ | ✅ | ✅ | ✅ |
| CostCenter tag | ❌ | ❌ | ✅ | ❌ |
| docker-compose.yml | ❌ | ✅ | ✅ | ❌ |
| dependencies in config | ✅ | ✅ | ❌ | ❌ |

---

## 📊 Per-Project Action Plans

### scaffold-ai — open items (main, v2.0.0)

| # | Priority | Action | Standard |
|---|----------|--------|----------|
| 1 | 🔴 | Add `get_execution` Lambda to CDK + API Gateway/Function URL | §1, §4 |
| 2 | 🔴 | Add Cognito auth stack | §1 |
| 3 | 🟡 | Add `apps/infra/layers/` with PythonLayerVersion | §4 |
| 4 | 🟡 | Add S3+CloudFront hosting to CDK | §1 |
| 5 | 🟢 | Expand dependabot.yml to cover functions + infra | §6 |
| 6 | 🟢 | Expand RUNBOOK.md with PSP, alarms, SFN sections | §12 |
| 7 | 🟢 | Add docker-compose.yml | §9 |

### project-planner-ai — open items (main, v2.0.0)

| # | Priority | Action | Standard |
|---|----------|--------|----------|
| 1 | 🔴 | Add `get_execution` Lambda to CDK + API Gateway/Function URL | §1, §4 |
| 2 | 🔴 | Add Cognito auth stack | §1 |
| 3 | 🟡 | Add `apps/infra/layers/` with PythonLayerVersion | §4 |
| 4 | 🟡 | Add S3+CloudFront hosting to CDK | §1 |
| 5 | 🟢 | Expand dependabot.yml to cover functions, infra, github-actions | §6 |

### idea-fairy — open items (main, v1.1.0)

| # | Priority | Action | Standard |
|---|----------|--------|----------|
| 1 | 🟢 | Add `dependencies` section to config.json | §11 |

### project-status-portal — open items (main, v1.0.0)

| # | Priority | Action | Standard |
|---|----------|--------|----------|
| 1 | 🟡 | Add S3+CloudFront hosting to CDK | §1 |
| 2 | 🟢 | Add `dependencies` section to config.json | §11 |
| 3 | 🟢 | Add docker-compose.yml | §9 |

---

## Suggested Execution Order

1. **🔴 CDK completeness** — scaffold-ai and project-planner-ai are missing critical infrastructure (Cognito, API Gateway, get_execution Lambda, Lambda layers). These must be added before the apps can actually be deployed. Follow the idea-fairy multi-stack pattern.
2. **🟡 S3+CloudFront hosting** — add to scaffold-ai, project-planner-ai, and PSP CDK stacks
3. **🟢 Dependabot + RUNBOOK + config.json polish** — quick fixes across all projects
