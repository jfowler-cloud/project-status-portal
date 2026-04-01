# Changelog

All notable changes to Project Status Portal are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
Versioning follows [SemVer](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-03-06

### Added
- Initial stable release
- Cloudscape dashboard with split-panel project detail view
- Step Functions workflow fanning out CodeBuild test runs in parallel
- EventBridge daily schedule (`cron(0 9 * * ? *)`) — deployed and active
- Strands Fix Agent — analyzes failures, writes targeted fixes (≤3 files), opens GitHub draft PRs
- Complex Fix Agent (Opus via CodeBuild) — unlimited files, iterative fix-test-verify loop
- Deprecation checker — scans CDK stacks against AWS runtime EOL dates via AWS Health API
- Slack Block Kit notifications with per-project status, coverage, findings, and PR links
- Admin UI — manage projects, trigger runs, view config, initiate complex fixes
- Run history view with per-project drill-down
- Findings view with severity filtering (CRITICAL / HIGH / MEDIUM / LOW)
- Self-monitoring — PSP monitors its own test suite on every sweep
- Dark mode default with red accent (`#e8001c`) and localStorage persistence
- Cognito User Pool + Identity Pool auth (admin vs user roles)
- DynamoDB tables: Projects, TestRuns, ProjectRuns, Findings, Config (all with PITR)
- S3 + CloudFront hosting for the SPA
- CDK TypeScript infrastructure with snapshot + assertion tests (44 tests)
- 51 backend tests (99% coverage), 167 frontend tests (91% coverage)
- 8 Playwright E2E specs with screenshot generation for README
- CI pipeline (GitHub Actions) — backend, agents, frontend, infra jobs
- Security scanning in CI — npm audit, pip-audit, CodeQL
- Dependabot for all 4 package ecosystems
- CLAUDE.md, RUNBOOK.md for AI-assisted development and incident response
- PROJECT_STANDARDS.md — portfolio-wide standards document
