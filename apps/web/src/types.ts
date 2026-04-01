/**
 * Shared type definitions for the Project Status Portal frontend.
 * Mirrors DynamoDB table schemas (PSP-Projects, PSP-TestRuns, PSP-Findings,
 * PSP-ProjectRuns, PSP-ComplexFixRuns, PSP-Config).
 */

import type { StatusType, SeverityType } from './utils/formatters'

// ── Projects (PSP-Projects) ─────────────────────────────────────────────────

export interface TestCommands {
  backend: string | null
  frontend: string | null
  e2e: string | null
}

export interface Project {
  projectId: string
  name: string
  githubRepo: string
  branch?: string
  priority?: 'high' | 'medium' | 'low'
  highlyUtilized?: boolean
  disabled?: boolean
  lastRunStatus?: StatusType
  lastRunId?: string
  lastRunAt?: number
  lastCoverage?: number | null
  consecutiveSetupFailures?: number
  testCommands?: TestCommands
  coverageDropThresholdPercent?: number
  sourceType?: 'github' | 'codecommit'
  codecommitRepo?: string
  codecommitRegion?: string
}

// ── Test Runs (PSP-TestRuns) ─────────────────────────────────────────────────

export interface TestRunSummary {
  total: number
  passed: number
  failed: number
  skipped: number
}

export interface TestRun {
  runId: string
  status: StatusType
  triggeredBy?: string
  createdAt?: number
  completedAt?: number
  avgCoverage?: number | null
  summary?: TestRunSummary
}

// ── Findings (PSP-Findings) ──────────────────────────────────────────────────

export type FindingType = 'test_failure' | 'coverage_drop' | 'runtime_deprecation'

export interface Finding {
  runId: string
  findingId: string
  projectId: string
  type: FindingType
  severity: SeverityType
  title: string
  description?: string
  autoFixable?: boolean
  fixPrUrl?: string
  createdAt?: number
}

// ── Project Runs (PSP-ProjectRuns) ───────────────────────────────────────────

export interface ProjectRun {
  projectId: string
  runId: string
  status: StatusType
  coverage?: number | null
  startedAt?: number
  completedAt?: number
}

// ── Complex Fix Runs (PSP-ComplexFixRuns) ────────────────────────────────────

export interface ComplexFixRun {
  fixRunId: string
  projectId: string
  runId: string
  findingId: string
  status: StatusType
  agentType?: string
  startedAt?: number
  completedAt?: number
  result?: string
}

// ── Config (PSP-Config) ──────────────────────────────────────────────────────

export interface PipelineConfig {
  projectId: string
  repoName: string
  branch: string
  validationOnly: boolean
  deployed?: boolean
  lastDeployedAt?: string
}

export interface CodeCommitConfig {
  pipelines: PipelineConfig[]
}

export interface FindingsConfig {
  coverageDropThresholdPercent?: number
  autoFixSeverities?: string[]
  requireHighlyUtilized?: boolean
}

export interface PortalConfig {
  schedules?: { dailyCheck?: string }
  slack?: { webhookParameterName?: string }
  github?: { tokenSecretName?: string; prTargetBranch?: string; prDraft?: boolean }
  findings?: FindingsConfig
  codecommit?: CodeCommitConfig
  codebuild?: { maxConsecutiveSetupFailures?: number }
}

// ── Form types ───────────────────────────────────────────────────────────────

export interface ProjectFormData {
  projectId: string
  name: string
  githubRepo: string
  branch: string
  priority: string
  highlyUtilized: boolean
  testCommands: { backend: string; frontend: string; e2e: string }
  coverageDropThresholdPercent: number
  sourceType: 'github' | 'codecommit'
  codecommitRepo: string
  codecommitRegion: string
}

export interface PipelineFormData {
  projectId: string
  repoName: string
  branch: string
  validationOnly: boolean
}

// ── Run status response ──────────────────────────────────────────────────────

export interface RunStatusResponse {
  run: TestRun
  projectRuns?: ProjectRun[]
}
