# Project Portfolio Standards

> The foundational requirements every project must meet to be fully monitored by the Project Status Portal, maintainable unattended, and bootstrapped rapidly.

---

## Daily Workflow

```
Morning: PSP Dashboard -> situational awareness of all projects
  |
  v
Idea Fairy -> evaluate backlog, pick next work item
  |
  v
Project Planner -> design & plan new capabilities
  |
  v
Scaffold AI -> bootstrap new repo from this standard
  |
  v
Build -> write code with full test coverage from day one
  |
  v
PSP monitors it automatically from here on
```

**EventBridge schedule is live** — wired in `apps/infra/bin/project-status-portal.ts` and deployed. The dashboard receives fresh data every morning at 9 AM UTC without manual triggers.

---

## 1. Mono-Repo Structure

Every project follows the same directory layout so PSP's CodeBuild test runner, agents, and monitoring work without per-project customization.

```
project-name/
├── apps/
│   ├── agents/              # AI agents (Strands, Python)
│   │   ├── pyproject.toml
│   │   └── tests/
│   ├── functions/           # Lambda handlers (Python)
│   │   ├── pyproject.toml
│   │   └── tests/
│   ├── infra/               # CDK stacks (TypeScript)
│   │   ├── lib/
│   │   ├── test/            # Snapshot + assertion tests
│   │   └── package.json
│   └── web/                 # React frontend (TypeScript)
│       ├── src/
│       │   └── __tests__/
│       ├── e2e/             # Playwright specs
│       ├── vitest.config.ts
│       └── playwright.config.ts
├── config.json              # PSP-compatible project config
├── CLAUDE.md                # AI assistant instructions
├── dev.sh                   # Local dev startup script
└── README.md
```

### Variations

| Project Type | `apps/agents/` | `apps/functions/` | `apps/web/` | `apps/infra/` |
|-------------|:-:|:-:|:-:|:-:|
| Full-stack AI app | Y | Y | Y | Y |
| API-only service | - | Y | - | Y |
| Frontend-only | - | - | Y | Y |
| Agent-only | Y | Y | - | Y |

### Frontend Framework Strategy

**Default to React SPA (Vite) unless you have a specific reason for Next.js.** Most projects in this portfolio are internal tools, dashboards, and AI-assisted utilities — none of which need server-side rendering.

| Framework | When to Use | Hosting | Cost |
|-----------|------------|---------|------|
| **React + Vite (SPA)** | Default for all projects. Dashboards, internal tools, AI UIs, anything behind auth. | S3 + CloudFront | ~$1/mo |
| **Next.js (SSR)** | Only when SSR/ISR is genuinely required: public SEO pages, dynamic OG tags, server-side API proxying. | Amplify Hosting | Pay-per-request |

#### Why Prefer SPA

- **Simpler** — No server runtime, no cold starts, no SSR hydration mismatches
- **Cheaper** — S3 + CloudFront is pennies/month; Amplify Hosting charges per SSR request
- **Faster deploys** — Static files to S3 vs building + deploying a serverless SSR function
- **Cloudscape native** — AWS Cloudscape is designed for SPAs, not SSR
- **Auth pattern** — Amplify SDK + Cognito works identically in both, but SPA is simpler (no server-side session)
- **Already proven** — project-status-portal, idea-fairy, helping-hands all use this pattern successfully

#### When Next.js + Amplify Hosting Is Justified

Only use Next.js when the project genuinely needs one of:
- **SEO** — Public-facing pages that search engines must index (not behind auth)
- **Dynamic OG/meta tags** — Social sharing previews that require server-rendered HTML
- **Server-side API proxying** — Hiding API keys from the client (though Lambda functions handle this too)

If none of these apply, convert to React + Vite SPA.

#### Next.js on Amplify Hosting (When Needed)

For the rare case where Next.js is justified, deploy to **AWS Amplify Hosting** (not Vercel):

- **Pay-per-request** — no idle compute costs; Lambda@Edge handles SSR
- **CDK integration** — `@aws-cdk/aws-amplify-alpha` keeps infra in code
- **Preview branches** — automatic preview deployments on PRs
- **Everything in AWS** — no Vercel dependency, consistent billing

```typescript
import * as amplify from '@aws-cdk/aws-amplify-alpha';

const app = new amplify.App(this, 'WebApp', {
  sourceCodeProvider: new amplify.GitHubSourceCodeProvider({
    owner: 'jfowler-cloud',
    repository: projectName,
    oauthToken: SecretValue.secretsManager('psp/github-pat'),
  }),
  buildSpec: codebuild.BuildSpec.fromObjectToYaml({
    version: 1,
    frontend: {
      phases: {
        preBuild: { commands: ['cd apps/web && npm ci'] },
        build: { commands: ['npm run build'] },
      },
      artifacts: {
        baseDirectory: 'apps/web/.next',
        files: ['**/*'],
      },
    },
  }),
  platform: amplify.Platform.WEB_COMPUTE, // Enables SSR
});

app.addBranch('main', { autoBuild: true });
```

#### Applicability & Migration Plan

| Project | Current Framework | Current Hosting | Target | Action |
|---------|------------------|----------------|--------|--------|
| project-status-portal | React + Vite + Cloudscape | S3 + CloudFront | S3 + CloudFront | No change |
| idea-fairy | React + Vite + Cloudscape | S3 + CloudFront | S3 + CloudFront | No change |
| helping-hands | React + Vite + Cloudscape | S3 + CloudFront | S3 + CloudFront | No change |
| project-planner-ai | React + Vite + Tailwind | Vercel | **React + Vite SPA** | Migrate hosting to S3 + CloudFront |
| scaffold-ai | React + Vite + Tailwind | Vercel | **React + Vite SPA** | Migrate hosting to S3 + CloudFront |
| career-path-architect | Next.js + Tailwind | Vercel | **React + Vite SPA** | Migrate to Vite (internal tool) |
| forensics-ai | Next.js + Tailwind | TBD | **React + Vite SPA** | Build as Vite from the start |
| resume-tailor-ai | React + Cloudscape | CloudFront | S3 + CloudFront | No change |

**Note:** project-planner-ai and scaffold-ai have completed the Next.js → Vite migration and still use Tailwind CSS. Cloudscape can also be used with Tailwind projects if the red accent theme is applied via `tailwind.config.ts`.

---

## 2. UI Theme: Dark Mode with Red Accent

Every project with a frontend uses a consistent dark-mode-first design with a red accent color palette. This gives the portfolio a cohesive visual identity.

### Dark Mode Default

Dark mode is the default. Preference is persisted to `localStorage` and toggled via a button in the top navigation.

```typescript
// State initialization — defaults to dark
const [darkMode, setDarkMode] = useState<boolean>(() => {
  const saved = localStorage.getItem('${projectPrefix}-darkMode')
  return saved !== null ? JSON.parse(saved) : true
})

// Apply Cloudscape theme mode
useEffect(() => {
  applyMode(darkMode ? Mode.Dark : Mode.Light)
  localStorage.setItem('${projectPrefix}-darkMode', JSON.stringify(darkMode))
}, [darkMode])
```

### Red Accent Color Palette (Cloudscape)

For projects using AWS Cloudscape, override the default blue primary scale with this red palette in `index.css`:

```css
/* Red accent Cloudscape theme */
html body {
  --color-primary-50-1y05xv: #fff1f1 !important;
  --color-primary-100-f62fz9: #ffe0e0 !important;
  --color-primary-200-vubr4w: #ffc5c5 !important;
  --color-primary-300-5q65ox: #ff9a9a !important;
  --color-primary-400-n8h4bx: #ff5c5c !important;
  --color-primary-500-q9c16y: #e8001c !important;  /* Primary */
  --color-primary-600-1lcy1k: #cc0018 !important;
  --color-primary-700-n6k121: #a80014 !important;
  --color-primary-800-j9rj38: #8a0010 !important;
  --color-primary-900-a5kqrr: #6b000c !important;
}
```

**Key values:**
- Primary: `#e8001c`
- Hover/active: `#cc0018`
- Light backgrounds: `#fff1f1`
- Bright accent: `#ff5c5c`

### Red Accent for Non-Cloudscape Projects (Tailwind)

For projects using Tailwind CSS, add the red accent to `tailwind.config.ts`:

```typescript
// tailwind.config.ts
export default {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        accent: {
          50:  '#fff1f1',
          100: '#ffe0e0',
          200: '#ffc5c5',
          300: '#ff9a9a',
          400: '#ff5c5c',
          500: '#e8001c',  // Primary
          600: '#cc0018',
          700: '#a80014',
          800: '#8a0010',
          900: '#6b000c',
        }
      }
    }
  }
}
```

Usage in Tailwind classes:
```html
<button class="bg-accent-500 hover:bg-accent-600 text-white">Action</button>
<div class="border-accent-400">Highlighted</div>
<span class="text-accent-500">Red text</span>
```

### Dark Mode Toggle Button

Consistent placement and behavior across all projects:

```typescript
// In top navigation / header
{
  type: 'button',
  text: darkMode ? '☀️ Light' : '🌙 Dark',
  onClick: () => setDarkMode(d => !d),
}
```

### Applicability

| Project | UI Framework | Theme Approach |
|---------|-------------|----------------|
| project-status-portal | Cloudscape | CSS variable overrides (implemented) |
| idea-fairy | Cloudscape | CSS variable overrides |
| helping-hands | Cloudscape | CSS variable overrides |
| project-planner-ai | Tailwind | `tailwind.config.ts` accent colors |
| scaffold-ai | Tailwind | `tailwind.config.ts` accent colors |
| career-path-architect | Tailwind | `tailwind.config.ts` accent colors |
| forensics-ai | Tailwind | `tailwind.config.ts` accent colors |
| resume-tailor-ai | Cloudscape/Tailwind | Whichever framework is used |

### Bootstrap Requirement

Scaffold AI must include the appropriate theme config when generating new repos:
- If Cloudscape project → include `index.css` with red palette overrides
- If Tailwind project → include `tailwind.config.ts` with accent colors
- Both → dark mode default with localStorage persistence and toggle button

---

## 3. Test Coverage Requirements

### Targets

| Layer | Minimum Coverage | Framework | Report Format |
|-------|:---:|---|---|
| **Frontend unit** | 95% lines | Vitest + React Testing Library | Istanbul JSON |
| **Frontend E2E** | All critical user flows | Playwright | JSON reporter |
| **Backend unit** | 95% lines | pytest + moto | coverage.json |
| **Backend E2E** | Workflow contract tests | pytest | coverage.json |
| **Agents** | 95% lines | pytest + mocked tools | coverage.json |
| **CDK infra** | Snapshots + assertions | Jest + CDK assertions | - |

### Frontend Unit Tests (Vitest)

Every source file in `src/` must have a corresponding test in `src/__tests__/`.

**Must test:**
- Component rendering with props and state variations
- User interactions (clicks, form submissions, selections)
- API call success and error paths
- Loading, empty, and error states
- Conditional rendering (role-based, feature flags)
- Hook behavior (polling, cleanup, edge cases)
- Utility/formatter functions (all branches)

**vitest.config.ts must include:**
```ts
coverage: {
  provider: 'istanbul',
  reporter: ['text', 'json', 'lcov'],
  include: ['src/**/*.{ts,tsx}'],
  exclude: ['src/main.tsx', 'src/test/**'],
  thresholds: {
    lines: 95,
    branches: 90,
    functions: 90,
    statements: 95
  }
}
```

### Frontend E2E Tests (Playwright)

One spec per major user flow. Located in `apps/web/e2e/`.

**Must cover:**
- Navigation between all views
- Data loading and display
- CRUD operations (create, read, update, delete)
- Role-based access (admin vs user)
- Error states and recovery
- Form validation

### README Screenshot Generation (Playwright)

Every project with a frontend must have a dedicated `e2e/screenshots.spec.ts` that generates the `docs/images/` screenshots used in the README. Screenshots are produced by the same Playwright + mock infrastructure used for E2E tests — no live AWS required.

**Pattern (mirrors PSP):**

```
apps/web/
├── e2e.html                    # Separate HTML entry that bypasses Cognito auth
├── src/test/
│   ├── e2e-main.tsx            # App rendered with __E2E_USER__ instead of Authenticator
│   └── e2e-auth-stub.ts        # fetchAuthSession() returns fake credentials
├── e2e/
│   ├── helpers.ts              # setUser(), mockAuth(), mockDynamoDB(), mockLambda()
│   └── screenshots.spec.ts     # Captures docs/images/*.png
└── vite.config.ts              # mode === 'e2e' → rollupOptions.input = e2e.html
```

**package.json scripts required:**

```json
{
  "build:e2e": "vite build --mode e2e",
  "test:e2e": "playwright test"
}
```

**To regenerate screenshots:**

```bash
cd apps/web
npm run build:e2e
npx playwright test e2e/screenshots.spec.ts
```

**Requirements:**
- One screenshot per major view (dashboard, detail panel, admin, etc.)
- Use `test.use({ viewport: { width: 1600, height: 900 } })` for consistent sizing
- Mock all AWS calls (DynamoDB, Lambda, Cognito) — never hit live AWS
- Output path hardcoded to `docs/images/` in the project root
- `playwright.config.ts` uses `vite preview` (not `vite dev`) so screenshots reflect the production build

### Backend Unit Tests (pytest)

Every handler in `apps/functions/` and every agent in `apps/agents/` must have tests.

**Must test:**
- Happy path for each handler
- Input validation (missing/invalid params)
- Not-found cases (404)
- AWS service error handling (DynamoDB, S3, CodeBuild, etc.)
- Business logic edge cases
- Rate limiting / duplicate prevention

**pytest config must include:**
```ini
[tool.pytest.ini_options]
addopts = "--cov=. --cov-report=json --cov-report=term-missing -q"
markers = [
    "unit: fast isolated tests",
    "integration: tests requiring mocked AWS services",
    "slow: tests that take >5s"
]
```

### Backend E2E / Contract Tests

Located in `apps/functions/tests/integration/`.

**Must verify:**
- Data shapes passed between Step Functions tasks match expected schemas
- S3 artifact key patterns are consistent
- DynamoDB state transitions are correct across the full workflow
- Error propagation (upstream failure -> downstream handling)

### CDK Infrastructure Tests

Located in `apps/infra/test/`.

**Must include:**
- Snapshot tests for every stack (catch unintended changes)
- Assertion tests for:
  - DynamoDB table schemas, GSIs, billing mode
  - Lambda memory, timeout, env vars, layers
  - IAM policies (least privilege)
  - Step Functions state machine structure
  - API Gateway / Cognito configuration

---

## 4. PSP Integration Requirements

For the Project Status Portal to monitor a project, it needs:

### config.json (project root)

```json
{
  "testCommands": {
    "backend": "cd apps/functions && uv run pytest tests/ --cov=. --cov-report=json -q",
    "frontend": "cd apps/web && npm run test:coverage",
    "e2e": "cd apps/web && npm run test:e2e"
  }
}
```

### Test Output Format

PSP's `parse_test_results` Lambda expects these artifacts in S3:

| File | Format | Producer |
|------|--------|----------|
| `backend-results.json` | pytest JSON report | `pytest --json-report` |
| `backend-coverage.json` | coverage.py JSON | `pytest --cov --cov-report=json` |
| `frontend-results.json` | vitest JSON reporter | vitest config |
| `frontend-coverage.json` | Istanbul JSON | vitest coverage |
| `e2e-results.json` | Playwright JSON reporter | playwright config |

### package.json Scripts (Frontend)

```json
{
  "scripts": {
    "test": "vitest --run",
    "test:coverage": "vitest --run --coverage",
    "test:e2e": "playwright test",
    "test:e2e:headed": "playwright test --headed"
  }
}
```

### pyproject.toml Dependencies (Backend)

```toml
[dependency-groups]
dev = [
    "pytest>=8.0",
    "pytest-cov>=5.0",
    "pytest-json-report>=1.5",
    "moto[dynamodb,s3,ssm,secretsmanager]>=5.0"
]
```

### Lambda Layer Standard

Lambda layers are **built by CDK at deploy time via Docker** — pre-built package directories are never committed to the repo.

#### Directory structure

```
apps/infra/layers/
├── shared/
│   ├── requirements.txt      # packages CDK installs into the layer
│   └── <source files>.py     # shared Python modules (config.py, db.py, etc.)
└── agents/
    └── requirements.txt      # agent-specific packages (strands-agents, etc.)
```

#### CDK definition (`PythonLayerVersion` from `@aws-cdk/aws-lambda-python-alpha`)

```typescript
import { PythonLayerVersion } from '@aws-cdk/aws-lambda-python-alpha';

// CDK reads requirements.txt + any .py source files, bundles via Docker,
// uploads the result to S3 as a versioned layer — no python/ dir committed.
const sharedLayer = new PythonLayerVersion(this, 'SharedLayer', {
  entry: path.join(__dirname, '..', 'layers', 'shared'),
  compatibleRuntimes: [lambda.Runtime.PYTHON_3_13],
  compatibleArchitectures: [lambda.Architecture.ARM_64],
  description: 'Shared utilities — pydantic-settings, powertools, xray',
});

const agentsLayer = new PythonLayerVersion(this, 'AgentsLayer', {
  entry: path.join(__dirname, '..', 'layers', 'agents'),
  compatibleRuntimes: [lambda.Runtime.PYTHON_3_13],
  compatibleArchitectures: [lambda.Architecture.ARM_64],
  description: 'Strands agents core',
});
```

#### `.gitignore` rule (required)

```gitignore
# Lambda layers — built by CDK PythonLayerVersion at deploy time
apps/infra/layers/*/python/
```

**What to commit:** `requirements.txt` and any shared `.py` source files.
**Never commit:** the `python/` subdirectory (installed packages) — CDK regenerates it on every deploy.

#### `requirements.txt` conventions

```
# shared layer — boto3/botocore are provided by Lambda runtime, don't add them
pydantic-settings>=2.0.0,<3
aws-lambda-powertools>=3.0.0,<4
aws-xray-sdk>=2.14.0,<3

# agents layer — boto3/pydantic/powertools already in shared layer
strands-agents>=1.0.0,<2
```

---

## 5. Observability & Monitoring

### CloudWatch Integration

Every project should emit metrics and logs that PSP can consume for real-time health.

#### Lambda Functions (Required)

```python
# Use AWS Lambda Powertools in every handler
from aws_lambda_powertools import Logger, Metrics, Tracer

logger = Logger(service="project-name")
metrics = Metrics(namespace="ProjectName")
tracer = Tracer()

@logger.inject_lambda_context
@metrics.log_metrics
@tracer.capture_lambda_handler
def handler(event, context):
    ...
```

**Standard metrics to emit:**
| Metric | Unit | When |
|--------|------|------|
| `Invocations` | Count | Every handler call |
| `Errors` | Count | Unhandled exceptions |
| `Duration` | Milliseconds | Handler execution time |
| `BusinessLogicFailure` | Count | Validation failures, not-found, etc. |

#### CloudWatch Alarms (Required)

Every project must define these alarms in its CDK stack:

| Alarm | Threshold | Action |
|-------|-----------|--------|
| Lambda error rate | > 5% over 5 min | SNS -> Slack |
| Lambda duration P99 | > 80% of timeout | SNS -> Slack |
| DynamoDB throttled requests | > 0 over 1 min | SNS -> Slack |
| Step Functions execution failed | > 0 | SNS -> Slack |
| API 5xx rate | > 1% over 5 min | SNS -> Slack |

#### CloudWatch Dashboard (Recommended)

Each project should have a CloudWatch dashboard with:
- Lambda invocations, errors, duration (per function)
- DynamoDB read/write capacity, throttles
- Step Functions execution count, success rate, duration
- API Gateway request count, latency, 4xx/5xx rates

#### PSP CloudWatch Integration (Future)

PSP should pull these metrics to show real-time operational health alongside test health:
- Current error rate per project
- P99 latency trends
- Active alarms
- Cost per project (via Cost Explorer tags)

**Tagging standard** (for cost tracking and metric filtering):
```typescript
Tags.of(stack).add('Project', 'project-name');
Tags.of(stack).add('Environment', 'production');
Tags.of(stack).add('ManagedBy', 'cdk');
```

---

## 6. CI/CD Pipeline

Every project must have a GitHub Actions workflow.

### .github/workflows/ci.yml

```yaml
name: CI
on: [push, pull_request]

jobs:
  frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
      - run: cd apps/web && npm ci                      # Use ci, not install
      - run: cd apps/web && npx tsc --noEmit            # Type check
      - run: cd apps/web && npm run test:coverage       # Unit + coverage
      # E2E tests belong in deployment pipeline (CodeBuild), not CI

  backend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v4
      - run: cd apps/functions && uv sync --frozen --group dev  # Reproducible builds
      - run: cd apps/functions && uv run ruff check .   # Lint
      - run: cd apps/functions && uv run pytest tests/  # Unit + coverage
      - run: cd apps/functions && uv run pip-audit      # Security scan

  agents:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v4
      - run: cd apps/agents && uv sync --frozen --group dev
      - run: cd apps/agents && uv run pytest tests/
      - run: cd apps/agents && uv run pip-audit

  infrastructure:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
      - run: cd apps/infra && npm ci
      - run: cd apps/infra && npx cdk synth             # Validate templates
      - run: cd apps/infra && npm test                  # Snapshot + assertions

  security:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: github/codeql-action/init@v3
        continue-on-error: true                         # Don't block on permission issues
        with:
          languages: javascript, python
      - uses: github/codeql-action/analyze@v3
        continue-on-error: true
```

### CI Best Practices

**Dependency Management:**
- Use `uv sync --frozen` for reproducible Python builds
- Use `npm ci` instead of `npm install` for Node.js
- Always specify `--group dev` for dependency-groups (functions/agents)
- Always specify `--extra dev` for optional-dependencies (backend)
- Include `pip-audit` in all Python dev dependencies

**Test Separation:**
- Unit tests and integration tests run in GitHub Actions CI
- E2E tests with Playwright run in deployment pipeline (CodeBuild)
- Keep CI fast by avoiding heavy browser automation

**CDK Snapshot Testing:**
- Normalize non-deterministic values (Lambda asset hashes, timestamps)
- Use JSON replacer to standardize values between CI and local:
  ```typescript
  const normalized = JSON.parse(JSON.stringify(template.toJSON(), (key, value) => {
    if (key === 'S3Key' && typeof value === 'string' && value.endsWith('.zip')) {
      return 'NORMALIZED_ASSET_HASH.zip';
    }
    return value;
  }));
  expect(normalized).toMatchSnapshot();
  ```

**Security Scanning:**
- Use `continue-on-error: true` for CodeQL if repository permissions aren't configured
- Use `continue-on-error: true` for npm audit on transitive dev dependencies
- Keep security scans but don't block CI on permission/config issues

### Branch Protection

- Require CI pass before merge to main
- Require at least 1 approval on PRs
- No force-push to main

### Dependency Security Scanning

Every CI pipeline must include supply chain security checks:

```yaml
  security:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      # Frontend
      - run: cd apps/web && npm audit --audit-level=high
      - run: cd apps/web && npx license-checker --failOn 'GPL-3.0'

      # Backend
      - uses: astral-sh/setup-uv@v4
      - run: cd apps/functions && uv run pip-audit
      - run: cd apps/agents && uv run pip-audit

      # GitHub native
      - uses: github/codeql-action/init@v3
      - uses: github/codeql-action/analyze@v3
```

Additionally, enable **Dependabot** on every repo:

```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/apps/web"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5

  - package-ecosystem: "pip"
    directory: "/apps/functions"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5

  - package-ecosystem: "pip"
    directory: "/apps/agents"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5

  - package-ecosystem: "npm"
    directory: "/apps/infra"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5
```

**PSP integration:** PSP should track Dependabot alerts as a new finding type (`dependency_vulnerability`) alongside test failures and deprecations.

---

## 7. Secrets Management & Rotation

### Current Secrets

| Secret | Storage | Used By | Rotation |
|--------|---------|---------|----------|
| GitHub PAT | Secrets Manager (`psp/github-pat`) | Fix agents, PR creation | **Not automated** |
| Slack webhook URL | SSM Parameter (`psp/slack-webhook-url`) | SlackNotify Lambda | **Not automated** |
| Cognito credentials | Cognito (auto-managed) | Frontend auth | Automatic |

### Requirements

1. **GitHub PAT**: Use fine-grained tokens with minimum scope. Set expiration to 90 days. Add a CloudWatch alarm or PSP finding when token is within 14 days of expiry.
2. **Slack webhook URL**: Rotate if team channel changes. No expiry, but validate on every use (log failures).
3. **Per-project secrets**: Any project-specific secrets (API keys, third-party tokens) must be in Secrets Manager with automatic rotation configured via Lambda rotation function where supported.

### Rotation Monitoring

PSP should add a `secret_expiry` finding type:
- CRITICAL: Secret expires within 7 days
- HIGH: Secret expires within 14 days
- MEDIUM: Secret expires within 30 days

A lightweight Lambda can check Secrets Manager metadata for `RotationRules` and `LastRotatedDate` on the daily schedule.

---

## 8. Bootstrap Checklist

When Scaffold AI creates a new project, it must generate all of the following:

### Files

- [ ] `apps/web/` — React + Vite + Cloudscape + Amplify scaffold
- [ ] `apps/web/src/index.css` — Red accent Cloudscape theme (or `tailwind.config.ts` with accent colors)
- [ ] `apps/web/vitest.config.ts` — With coverage thresholds
- [ ] `apps/web/playwright.config.ts` — E2E config
- [ ] `apps/web/src/__tests__/App.test.tsx` — Starter test
- [ ] `apps/web/e2e/01-navigation.spec.ts` — Starter E2E
- [ ] `apps/web/e2e/screenshots.spec.ts` — README screenshot generation
- [ ] `apps/web/e2e.html` — E2E entry bypassing Cognito auth
- [ ] `apps/web/src/test/e2e-main.tsx` — App rendered with mock user
- [ ] `apps/web/src/test/e2e-auth-stub.ts` — Fake fetchAuthSession()
- [ ] `apps/functions/` — Lambda handler scaffold with Powertools
- [ ] `apps/functions/tests/conftest.py` — moto fixtures, env vars
- [ ] `apps/functions/tests/test_*.py` — Starter test per handler
- [ ] `apps/agents/` — Strands agent scaffold (if applicable)
- [ ] `apps/agents/tests/` — Agent tests with mocked tools
- [ ] `apps/infra/lib/` — CDK stacks (database, auth, functions, workflow)
- [ ] `apps/infra/test/` — Snapshot + assertion tests
- [ ] `config.json` — PSP-compatible project config
- [ ] `.github/workflows/ci.yml` — CI pipeline
- [ ] `CLAUDE.md` — AI assistant context
- [ ] `dev.sh` — Local dev startup
- [ ] `docker-compose.yml` — LocalStack for local AWS simulation
- [ ] `.github/dependabot.yml` — Dependency security scanning
- [ ] `RUNBOOK.md` — Incident response and triage guide
- [ ] `CHANGELOG.md` — Version history
- [ ] `README.md` — Project overview

### PSP Registration

After bootstrap, the project must be added to PSP's config:
1. Add entry to `project-status-portal/config.json` projects array
2. Run `SeedProjects` Lambda (or use Admin UI) to register
3. Verify first test run passes in PSP dashboard

---

## 9. Local Development Environment

Every project must be runnable locally without deploying to AWS.

### docker-compose.yml (Required)

```yaml
version: '3.8'
services:
  localstack:
    image: localstack/localstack:latest
    ports:
      - "4566:4566"       # All AWS services
    environment:
      - SERVICES=dynamodb,s3,secretsmanager,ssm,lambda,stepfunctions
      - DEFAULT_REGION=us-east-1
      - DOCKER_HOST=unix:///var/run/docker.sock
    volumes:
      - "/var/run/docker.sock:/var/run/docker.sock"
      - "./scripts/localstack-init:/etc/localstack/init/ready.d"
```

### scripts/localstack-init/setup.sh

Bootstrap script that creates DynamoDB tables, seeds test data, and sets up SSM parameters locally. Must mirror CDK stack definitions.

### dev.sh Requirements

```bash
#!/bin/bash
# 1. Start LocalStack
docker-compose up -d

# 2. Wait for LocalStack ready
until curl -s http://localhost:4566/_localstack/health | grep -q '"dynamodb": "running"'; do sleep 1; done

# 3. Backend: run functions locally (e.g., SAM local or direct invoke)
cd apps/functions && uv sync &

# 4. Frontend: start Vite dev server pointing at LocalStack
cd apps/web && VITE_AWS_ENDPOINT=http://localhost:4566 npm run dev &
```

### Why This Matters

Without local AWS simulation, every test and development iteration requires a deployed environment. This slows feedback loops, costs money, and makes it impossible to develop offline or on planes.

### Acceptable Alternative: Develop Against Deployed AWS

For projects using Strands agents, AgentCore, or other services that don't run locally (Bedrock, EventBridge Scheduler), developing against a deployed testing-tier environment is the preferred approach. In this case:

- `dev.sh` starts only the frontend Vite dev server, pointing at deployed AWS resources
- Unit tests still mock all AWS SDK calls (no live AWS required for `pytest` or `vitest`)
- LocalStack is provided for future offline use but is not required for the daily dev loop
- `config.json` should include a `testingTier` deployment at low cost (Haiku, on-demand DynamoDB)

---

## 10. Versioning & Release Strategy

### Semantic Versioning

Every project uses [SemVer](https://semver.org/):
- **MAJOR**: Breaking changes to APIs, data models, or infrastructure
- **MINOR**: New features, new Lambda functions, new UI views
- **PATCH**: Bug fixes, test improvements, dependency updates

### Git Tags

```bash
# Tag releases on main
git tag -a v1.2.0 -m "Add findings export feature"
git push origin v1.2.0
```

### CHANGELOG.md (Required)

Every project must maintain a changelog following [Keep a Changelog](https://keepachangelog.com/) format:

```markdown
# Changelog

## [1.2.0] - 2026-03-06
### Added
- Findings export to CSV
- CloudWatch alarm for DynamoDB throttles

### Fixed
- Coverage drop detection for projects with no previous run

## [1.1.0] - 2026-02-20
### Added
- Admin settings tab for runtime configuration
```

### Release Workflow

1. Work on feature branch
2. CI passes (tests, coverage, security)
3. PR merged to main
4. Tag release: `git tag -a vX.Y.Z`
5. CDK deploy triggered (manual or CI)
6. PSP picks up new version on next run

### PSP Integration

PSP should track the deployed version of each project:
- Display current version tag on dashboard
- Flag if main has undeployed commits (drift detection)

---

## 11. Cross-Project Dependency Tracking

### The Problem

Projects are not fully independent. If Idea Fairy depends on a shared Lambda layer, or if Helping Hands uses the same Cognito pool, a break in one can cascade.

### Dependency Map

Each project's `config.json` should declare dependencies:

```json
{
  "dependencies": {
    "sharedInfra": ["cognito-pool", "artifacts-bucket"],
    "sharedLibs": [],
    "upstreamProjects": []
  }
}
```

### PSP Behavior

When a project fails:
1. Check if any other project declares it as an `upstreamProject`
2. If so, flag those downstream projects with a `dependency_risk` finding (MEDIUM severity)
3. Show dependency graph in PSP dashboard (future feature)

### Current Known Dependencies

| Project | Depends On | Shared Resources |
|---------|-----------|-----------------|
| All projects | Cognito user pool | Auth (if shared) |
| Fix/Complex Fix agents | GitHub PAT secret | Secrets Manager |
| All projects | PSP itself | Monitoring |

---

## 12. Runbook & Incident Response

### RUNBOOK.md (Required per Project)

Every project must have a runbook covering:

```markdown
# Runbook: [Project Name]

## Quick Reference
- **Dashboard:** PSP dashboard -> select project
- **Logs:** CloudWatch Log Group: /aws/lambda/[project]-[function]
- **Alarms:** CloudWatch Alarms filtered by Project tag

## Common Scenarios

### Tests failing in PSP
1. Open PSP dashboard, click the failing project
2. Review findings in the Findings tab
3. Check if it's a flaky test (re-trigger single project run)
4. If persistent: check CloudWatch logs for the CodeBuild run
5. If auto-fixable: PSP's fix agent may already have a draft PR

### Lambda errors spiking
1. Open CloudWatch -> Log Insights for the function
2. Query: `fields @timestamp, @message | filter @message like /ERROR/ | sort @timestamp desc`
3. Check if it's a transient AWS issue (DynamoDB throttle, cold start)
4. Check if a recent deploy introduced a regression (compare with last tag)

### Coverage dropped
1. PSP will show a COVERAGE_DROP finding
2. Check the PR that caused it — were tests removed or was code added without tests?
3. If coverage drop is intentional, update `coverageDropThresholdPercent` in PSP config

### Project shows SETUP_FAILURE
1. Usually a git clone or dependency install issue
2. Check CodeBuild logs for the failed build
3. Common causes: expired GitHub PAT, deleted branch, broken package-lock.json
4. PSP auto-disables after 3 consecutive setup failures

### Secret expiring
1. Check Secrets Manager for the secret's rotation status
2. Generate new token (GitHub Settings -> Developer Settings -> Fine-grained PATs)
3. Update in Secrets Manager
4. Verify with a manual PSP run
```

### PSP-Level Runbook

PSP itself needs a runbook covering:
- How to manually trigger a run (dashboard button or direct Lambda invoke)
- How to re-run a single project
- How to register a new project
- How to handle the EventBridge schedule being disabled
- How to debug Step Functions execution (console -> state machine -> execution)
- How to check CodeBuild logs for a specific project run

---

## 13. Cost Monitoring

### AWS Budget Alarms (Required)

Every project must have a budget alert in its CDK stack:

```typescript
import * as budgets from 'aws-cdk-lib/aws-budgets';

new budgets.CfnBudget(this, 'ProjectBudget', {
  budget: {
    budgetName: `${projectName}-monthly`,
    budgetLimit: { amount: 10, unit: 'USD' },
    budgetType: 'COST',
    timeUnit: 'MONTHLY',
    costFilters: {
      TagKeyValue: [`user:Project$${projectName}`]
    }
  },
  notificationsWithSubscribers: [{
    notification: {
      comparisonOperator: 'GREATER_THAN',
      notificationType: 'ACTUAL',
      threshold: 80,
      thresholdType: 'PERCENTAGE'
    },
    subscribers: [{
      address: 'your-email@example.com',
      subscriptionType: 'EMAIL'
    }]
  }]
});
```

### Cost Tagging Standard

Every AWS resource must be tagged for cost attribution:

```typescript
Tags.of(stack).add('Project', 'project-name');
Tags.of(stack).add('Environment', 'production');
Tags.of(stack).add('ManagedBy', 'cdk');
Tags.of(stack).add('CostCenter', 'portfolio');
```

### PSP Cost Integration (Future)

PSP should display per-project cost on the dashboard:
- Pull from Cost Explorer API (daily, filtered by Project tag)
- Show 30-day trend
- Alert if any project exceeds its budget threshold

### Expected Cost Ranges

| Resource | Expected Monthly Cost | Alert Threshold |
|----------|:---:|:---:|
| DynamoDB (on-demand) | $1-3 | $10 |
| Lambda | $0-1 | $5 |
| CodeBuild (PSP runs) | $1-5 | $15 |
| S3 (artifacts) | < $1 | $3 |
| Cognito | Free tier | $1 |
| **Total per project** | **$3-10** | **$25** |

### Graviton / ARM_64 for Lambda (Required)

All Lambda functions and layers **must** use Graviton (ARM_64) processors to reduce costs by ~20%. AWS Lambda on Graviton provides better price-performance than x86_64.

#### Lambda Functions

Every Lambda function definition must include `architecture: lambda.Architecture.ARM_64`:

```typescript
new lambda.Function(this, 'MyFunction', {
  runtime: lambda.Runtime.PYTHON_3_13,
  architecture: lambda.Architecture.ARM_64,
  handler: 'handler.handler',
  code: lambda.Code.fromAsset('lambda/functions'),
  // ...
});
```

#### Lambda Layers

Every layer must declare ARM_64 compatibility:

```typescript
const layer = new PythonLayerVersion(this, 'SharedLayer', {
  entry: path.join(__dirname, '..', 'layers', 'shared'),
  compatibleRuntimes: [lambda.Runtime.PYTHON_3_13],
  compatibleArchitectures: [lambda.Architecture.ARM_64],
  description: 'Shared utilities',
});
```

#### Dependency Compatibility

Before adding a new Python dependency, verify it ships pre-built `manylinux_aarch64` wheels on PyPI. Most pure-Python packages work on any architecture. Packages with C extensions (e.g., `pydantic-core`, `cryptography`, `numpy`) must have ARM_64 wheels available.

#### CodeBuild (Future)

CodeBuild projects remain on x86_64 (`BUILD_GENERAL1_SMALL`, `aws/codebuild/standard:7.0`) due to Playwright Chromium requiring x86. Migration to ARM_CONTAINER is planned once the custom build image is rebuilt for `amazonlinux-aarch64-standard:5.0`.

### Python Runtime Standard

All Lambda functions **must** use `lambda.Runtime.PYTHON_3_13`. When AWS releases newer runtimes, upgrade after verifying all dependencies ship compatible wheels.

---

## 14. Accessibility Testing

### Requirement

Every project with a frontend must include basic accessibility validation.

### Playwright + axe-core (Required)

Add to E2E test suite:

```typescript
import AxeBuilder from '@axe-core/playwright';

test('page has no accessibility violations', async ({ page }) => {
  await page.goto('/');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});
```

**Must cover:**
- One axe scan per major view/page
- Focus management on modal open/close
- Keyboard navigation for all interactive elements

### Why This Matters

Cloudscape is accessible by default, but custom interactions (modals, dynamic tables, split panels) can break a11y. A single axe check per page catches regressions automatically.

### Dependencies

```json
{
  "devDependencies": {
    "@axe-core/playwright": "^4.8.0"
  }
}
```

---

## 15. Performance Baselines

### Requirement

Every project must establish and monitor performance baselines to detect regressions.

### Backend: Lambda Duration Tracking

PSP already captures test duration. Add:

```python
# In every handler, emit duration metric
metrics.add_metric(name="HandlerDuration", unit=MetricUnit.Milliseconds, value=duration_ms)
```

CloudWatch alarm if P99 exceeds 80% of Lambda timeout:

```typescript
fn.metricDuration({ statistic: 'p99' }).createAlarm(this, 'P99Alarm', {
  threshold: fn.timeout!.toMilliseconds() * 0.8,
  evaluationPeriods: 3,
});
```

### Frontend: Core Web Vitals (Recommended)

For user-facing apps, track in Playwright E2E:

```typescript
test('meets performance baseline', async ({ page }) => {
  await page.goto('/');
  const metrics = await page.evaluate(() => JSON.stringify(performance.getEntriesByType('navigation')));
  const nav = JSON.parse(metrics)[0];
  expect(nav.domContentLoadedEventEnd).toBeLessThan(3000); // 3s max
});
```

### Load Testing (For High-Traffic Projects)

Projects marked `highlyUtilized: true` should have a k6 or Artillery load test:

```javascript
// k6 script: load-test.js
import http from 'k6/http';
export const options = { vus: 10, duration: '30s' };
export default function () {
  http.get('https://api.example.com/projects');
}
```

Run periodically (weekly) and track results over time.

---

## 16. Environment Strategy & Multi-Account

### Account Layout

```
┌─────────────────────────────────────────────────────────┐
│  TESTING ACCOUNT                                        │
│                                                         │
│  ┌─────────────────────────────┐                        │
│  │ Project Status Portal (PSP) │                        │
│  │  - Dashboard (Cloudscape)   │                        │
│  │  - Step Functions workflow   │                        │
│  │  - DynamoDB tables          │                        │
│  │  - Cognito auth             │  ┌──────────────────┐  │
│  │  - EventBridge schedule     │  │ Ephemeral Stacks │  │
│  └──────────┬──────────────────┘  │ (per test run)   │  │
│             │                     │  - Clone repo     │  │
│             │ CodeBuild           │  - cdk deploy     │  │
│             ├────────────────────>│  - run tests      │  │
│             │                     │  - cdk destroy    │  │
│             │                     └──────────────────┘  │
│             │                                           │
│             │  Read-only cross-account                  │
│             │  CloudWatch access ────────────────┐      │
└─────────────┼───────────────────────────────────┼──────┘
              │                                   │
              │ PR created (if tests pass)        │
              v                                   v
┌─────────────────────────────────────────────────────────┐
│  GITHUB                                                 │
│                                                         │
│  PR merged to main                                      │
│       │                                                 │
│       v                                                 │
│  GitHub Actions (OIDC)                                  │
│       │                                                 │
│       │ AssumeRole via OIDC trust                       │
└───────┼─────────────────────────────────────────────────┘
        │
        v
┌─────────────────────────────────────────────────────────┐
│  PRODUCTION ACCOUNT                                     │
│                                                         │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │  idea-fairy   │  │helping-hands │  │resume-tailor │  │
│  │  (all stacks) │  │ (all stacks) │  │ (all stacks) │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  │
│                                                         │
│  CloudWatch metrics, logs, alarms (read by PSP)         │
│  Cognito user pools (per project or shared)             │
│  DynamoDB tables (production data)                      │
└─────────────────────────────────────────────────────────┘
```

### Why Two Accounts

| Concern | Single Account | Two Accounts |
|---------|:-:|:-:|
| PSP CodeBuild accidentally breaks prod | Possible | Impossible |
| IAM policy mistake exposes prod data | Possible | Contained |
| Cost attribution | Tag-based only | Account-level + tags |
| Testing deploys consume prod capacity | Yes | No |
| Blast radius of bad CDK deploy | Everything | Testing only |

### CDK Bootstrap (One-Time Setup)

Both accounts must be CDK-bootstrapped with trust relationships:

```bash
# Testing account: bootstrap normally
cdk bootstrap aws://111111111111/us-east-1

# Production account: trust GitHub Actions OIDC provider
cdk bootstrap aws://222222222222/us-east-1 \
  --trust arn:aws:iam::111111111111:root \
  --cloudformation-execution-policies arn:aws:iam::aws:policy/AdministratorAccess
```

### GitHub Actions OIDC for Prod Deploys

Production account trusts GitHub's OIDC provider directly — the testing account never has credentials to modify prod:

```yaml
# .github/workflows/deploy-prod.yml
name: Deploy to Production
on:
  push:
    branches: [main]

permissions:
  id-token: write
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: arn:aws:iam::222222222222:role/GitHubActionsDeployRole
          aws-region: us-east-1

      - run: cd apps/infra && npm ci
      - run: cd apps/infra && npx cdk deploy --all --require-approval never \
               -c account=prod -c region=us-east-1
```

### CDK Context for Account Selection

Each project's CDK app must support account-aware configuration via CDK context. Two context axes are standard across the portfolio:

**1. Deployment tier** (cost/model selection — applies today):

```typescript
// apps/infra/bin/app.ts
const config = JSON.parse(fs.readFileSync('config.json', 'utf-8'));
const tier = (app.node.tryGetContext('deploymentTier') || config.deploymentTier) as string;
const models = config.models[tier] || config.models['testing'];

// Deploy with: cdk deploy -c deploymentTier=optimized
// Tiers: testing (cheapest) | optimized | premium
```

**2. Account selection** (testing vs prod — applies when two accounts are set up):

```typescript
// apps/infra/bin/app.ts
const account = app.node.tryGetContext('account') || 'testing';

const config = {
  testing: {
    account: '111111111111',
    region: 'us-east-1',
    removalPolicy: RemovalPolicy.DESTROY,  // ephemeral stacks
  },
  prod: {
    account: '222222222222',
    region: 'us-east-1',
    removalPolicy: RemovalPolicy.RETAIN,   // protect data
  },
};
// Deploy with: cdk deploy -c account=prod
```

Both axes can be combined: `cdk deploy -c account=prod -c deploymentTier=optimized`

### Removal Policy Requirements

**Mandatory**: All stateful resources (DynamoDB tables, Cognito user pools, S3 buckets, ECR repositories) in production accounts **MUST** use `RemovalPolicy.RETAIN`. This is non-negotiable — accidental `cdk destroy` or stack replacement must never delete production data.

| Resource Type | Production | Dev/Testing |
|---------------|:----------:|:-----------:|
| DynamoDB tables (persistent) | **RETAIN** (required) | RETAIN or DESTROY |
| DynamoDB tables (ephemeral, TTL-based) | **RETAIN** (required) | DESTROY (default) or RETAIN |
| Cognito user pools | **RETAIN** (required) | RETAIN or DESTROY |
| S3 buckets (data/artifacts) | **RETAIN** (required) | RETAIN or DESTROY |
| S3 buckets (hosting/static) | **RETAIN** (required) | RETAIN or DESTROY |
| ECR repositories | **RETAIN** (required) | RETAIN or DESTROY |

**Dev/testing accounts**: DESTROY is acceptable for ephemeral or easily-recreated resources. RETAIN is preferred when the dev environment holds state worth preserving (e.g., PSP's DynamoDB tables in the dev account use RETAIN because they contain real monitoring history).

**Implementation**: Set removal policies explicitly on every stateful resource — never rely on CDK defaults. Use the account-aware config pattern above to drive the policy:

```typescript
const policy = isProd ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY;

new dynamodb.Table(this, 'MyTable', {
  // ...
  removalPolicy: policy,
  pointInTimeRecovery: true, // always enable for RETAIN tables
});
```

**PSP compliance check**: The test runner should flag any production stack where a stateful resource lacks an explicit `RemovalPolicy.RETAIN`.

### PSP Cross-Account CloudWatch Access

PSP in the testing account needs read-only access to prod metrics:

```typescript
// In prod account: sharing role
new iam.Role(this, 'PSPMetricsReader', {
  roleName: 'PSPCrossAccountMetricsReader',
  assumedBy: new iam.AccountPrincipal('111111111111'), // testing account
  inlinePolicies: {
    cloudwatch: new iam.PolicyDocument({
      statements: [new iam.PolicyStatement({
        actions: [
          'cloudwatch:GetMetricData',
          'cloudwatch:ListMetrics',
          'cloudwatch:DescribeAlarms',
          'logs:FilterLogEvents',
          'logs:GetQueryResults',
          'logs:StartQuery',
        ],
        resources: ['*'],
      })],
    }),
  },
});
```

### Ephemeral Testing Flow

When PSP's CodeBuild tests a project, it can optionally deploy an ephemeral copy:

```
1. Clone repo in CodeBuild
2. cdk deploy --all -c account=testing -c stackPrefix=test-{runId}
3. Run integration tests against the deployed stack
4. cdk destroy --all -c account=testing -c stackPrefix=test-{runId}
5. Report results back to PSP
```

This gives true E2E confidence without touching production.

### Migration Path

This doesn't need to happen all at once:

1. **Now**: Everything in one account (current state)
2. **Phase 1**: Create testing account, move PSP there, set up cross-account CloudWatch
3. **Phase 2**: Add GitHub OIDC deploy to prod for one project (idea-fairy)
4. **Phase 3**: Roll out to all projects
5. **Phase 4**: Ephemeral stack testing in CodeBuild

---

## 17. Disaster Recovery & Rollback

### DynamoDB Recovery

All tables have Point-in-Time Recovery (PITR) enabled. Recovery procedure:

```bash
# 1. Identify the corruption timestamp
# Check CloudWatch logs, PSP findings, or user reports

# 2. Restore table to a point in time (creates a NEW table)
aws dynamodb restore-table-to-point-in-time \
  --source-table-name PSP-Projects \
  --target-table-name PSP-Projects-Restored \
  --restore-date-time "2026-03-06T08:00:00Z"

# 3. Verify restored data
aws dynamodb scan --table-name PSP-Projects-Restored --max-items 5

# 4. Swap tables (update CDK env vars or rename)
# Option A: Update Lambda env vars to point at restored table
# Option B: Delete corrupted table, rename restored table
#   (DynamoDB doesn't support rename — export/import or update references)

# 5. Verify application works
# Trigger a manual PSP run to confirm
```

**Recovery Time Objective (RTO):** ~30 minutes (manual process)
**Recovery Point Objective (RPO):** Up to the second (PITR granularity)

### CDK Rollback

#### Bad Deploy — Stack Update Failed

CDK/CloudFormation automatically rolls back failed updates. No action needed unless the rollback itself fails.

```bash
# Check stack status
aws cloudformation describe-stacks --stack-name ProjectStatusPortal-Functions

# If stuck in UPDATE_ROLLBACK_FAILED:
aws cloudformation continue-update-rollback --stack-name ProjectStatusPortal-Functions
```

#### Bad Deploy — Stack Updated Successfully But App Is Broken

```bash
# 1. Identify the last known good commit
git log --oneline -10

# 2. Revert to it
git checkout v1.1.0  # or the last good tag

# 3. Redeploy
cd apps/infra && npx cdk deploy --all --require-approval never

# 4. Verify
# Check PSP dashboard, trigger a test run

# 5. Fix forward on a branch
git checkout main
git checkout -b fix/rollback-issue
# ... fix the problem, PR, merge, redeploy
```

#### Nuclear Option — Full Stack Rebuild

If a stack is irrecoverably broken:

```bash
# 1. Export DynamoDB data (tables have RETAIN policy, won't be deleted)
for table in PSP-Projects PSP-TestRuns PSP-ProjectRuns PSP-Findings PSP-Config; do
  aws dynamodb export-table-to-point-in-time \
    --table-arn arn:aws:dynamodb:us-east-1:ACCOUNT:table/$table \
    --s3-bucket backup-bucket \
    --s3-prefix "disaster-recovery/$(date +%Y%m%d)/"
done

# 2. Destroy the broken stack (tables RETAINED due to RemovalPolicy)
cd apps/infra && npx cdk destroy --all

# 3. Redeploy from last known good tag
git checkout v1.1.0
cd apps/infra && npx cdk deploy --all

# 4. Tables still exist (RETAIN policy) — Lambda env vars point at same table names
# No data loss. Verify with a PSP run.
```

### S3 Artifacts Recovery

Test artifacts are ephemeral (regenerated on each run). No backup needed. If the bucket is deleted, CDK redeploy creates a new one and the next test run repopulates it.

### Cognito Recovery

Cognito user pools cannot be restored from backup. Mitigation:

- User pools have `RemovalPolicy.RETAIN` — won't be deleted by `cdk destroy`
- If a pool is somehow deleted, users must re-register
- For critical apps, export user data periodically:

```bash
aws cognito-idp list-users --user-pool-id us-east-1_XXXXX > cognito-users-backup.json
```

### Secrets Recovery

| Secret | Recovery If Lost |
|--------|-----------------|
| GitHub PAT | Generate new one at github.com/settings/tokens, update Secrets Manager |
| Slack webhook | Create new incoming webhook in Slack workspace settings, update SSM |
| Cognito secrets | Managed by AWS, auto-rotated |

### Rollback Decision Tree

```
App is broken after deploy
  │
  ├── CloudFormation rolled back automatically?
  │     └── Yes → Check why it failed, fix, redeploy
  │
  ├── App deployed but returning errors?
  │     ├── Lambda errors? → Check CloudWatch logs
  │     │     ├── Code bug → git checkout last-tag, cdk deploy
  │     │     └── Config/env issue → Fix env vars in CDK, redeploy
  │     ├── DynamoDB errors? → Check throttles, table status
  │     │     └── Data corrupted → PITR restore (see above)
  │     └── Auth errors? → Check Cognito pool, identity pool config
  │
  └── Stack stuck in bad state?
        ├── UPDATE_ROLLBACK_FAILED → continue-update-rollback
        ├── DELETE_FAILED → Fix resource dependencies, retry
        └── Irrecoverable → Nuclear option (export data, destroy, redeploy)
```

### Testing Your Recovery

Every quarter, practice:

1. Restore a DynamoDB table from PITR to verify the process works
2. Deploy to a fresh testing account from the latest tag to verify full rebuild
3. Rotate the GitHub PAT and Slack webhook to verify secrets recovery
4. Destroy and redeploy one non-critical stack to verify `RemovalPolicy.RETAIN` protects data

---

## 18. Project Inventory & Compliance

| Project | Mono-Repo | FE Tests | BE Tests | E2E + Screenshots | CDK Tests | CI/CD | Dep Scan | CloudWatch | Runbook | Versioned | PSP |
|---------|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| **idea-fairy** | Y | ? | ? | ? | ? | ? | ? | ? | ? | ? | Y |
| **helping-hands** | Y | ? | ? | ? | ? | ? | ? | ? | ? | Y | Y |
| **project-status-portal** | Y | 68% (↑) | 82% (↑) | Y | N | N | N | Partial | N | N | Y |
| **resume-tailor-ai** | Partial | ? | ? | N | ? | ? | ? | ? | ? | ? | Y |
| **project-planner-ai** | Partial | ? | ? | ? | ? | ? | ? | ? | ? | ? | N |
| **scaffold-ai** | Partial | ? | ? | ? | ? | ? | ? | ? | ? | ? | N |
| **career-path-architect** | Partial | ? | ? | ? | ? | ? | ? | ? | ? | ? | N |
| **forensics-ai** | Custom | ? | ? | ? | ? | ? | ? | ? | ? | ? | N |
| **interview-prep-ai** | Empty | - | - | - | - | - | - | - | - | - | N |

**Action:** Audit each `?` and bring every project into compliance with this standard.

---

## 19. Definition of "Production Ready"

A project is production-ready when it meets ALL of the following:

1. Follows the mono-repo structure (Section 1)
2. Dark mode with red accent theme applied (Section 2)
3. Frontend unit coverage >= 95% lines with thresholds enforced (Section 3)
4. Frontend E2E covers all critical user flows including a11y checks, with `screenshots.spec.ts` generating `docs/images/` for the README (Sections 3, 14)
5. Backend unit coverage >= 95% lines with thresholds enforced (Section 3)
6. Backend contract/integration tests exist for multi-Lambda workflows (Section 3)
7. CDK snapshot + assertion tests exist for all stacks (Section 3)
8. CI/CD pipeline with dependency security scanning runs on every push (Sections 6, 7)
9. Dependabot enabled for all package ecosystems (Section 6)
10. Secrets have rotation policy or expiry monitoring (Section 7)
11. CloudWatch alarms configured for errors, latency, throttles (Section 5)
12. Cost budget alarm with project tagging (Section 13)
13. Runbook exists with common triage scenarios (Section 12)
14. CHANGELOG.md maintained, releases tagged with SemVer (Section 10)
15. Local dev environment works via docker-compose + LocalStack (Section 9)
16. Registered in PSP and passing daily automated runs (Section 4)
17. Cross-project dependencies declared (Section 11)
18. Performance baselines established (Section 15)
19. Deploys to prod via GitHub Actions OIDC, never directly (Section 16)
20. Disaster recovery documented and tested quarterly (Section 17)
21. CLAUDE.md exists with project context for AI-assisted development
