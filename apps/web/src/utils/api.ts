/**
 * AWS SDK helpers — DynamoDB direct access + Lambda invocations.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, QueryCommand, ScanCommand, GetCommand } from '@aws-sdk/lib-dynamodb'
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda'
import { fetchAuthSession } from 'aws-amplify/auth'
import { awsConfig } from '../config/amplify'

async function getCredentials() {
  const session = await fetchAuthSession()
  return session.credentials
}

async function getDdbClient() {
  const credentials = await getCredentials()
  const client = new DynamoDBClient({ region: awsConfig.region, credentials })
  return DynamoDBDocumentClient.from(client)
}

async function getLambdaClient() {
  const credentials = await getCredentials()
  return new LambdaClient({ region: awsConfig.region, credentials })
}

async function invokeLambda<T>(functionName: string, payload: unknown): Promise<T> {
  const client = await getLambdaClient()
  const response = await client.send(new InvokeCommand({
    FunctionName: functionName,
    Payload: JSON.stringify(payload),
  }))
  const body = JSON.parse(new TextDecoder().decode(response.Payload))
  if (body.statusCode && body.statusCode >= 400) {
    throw new Error(body.error || 'Lambda invocation failed')
  }
  return body
}

// ── Projects ──────────────────────────────────────────────────────────────────

export async function listProjects(): Promise<unknown[]> {
  const ddb = await getDdbClient()
  const result = await ddb.send(new ScanCommand({ TableName: awsConfig.tables.projects }))
  return result.Items ?? []
}

// ── Test Runs ─────────────────────────────────────────────────────────────────

export async function listTestRuns(): Promise<unknown[]> {
  const ddb = await getDdbClient()
  const result = await ddb.send(new ScanCommand({ TableName: awsConfig.tables.testRuns }))
  return (result.Items ?? []).sort((a: Record<string, unknown>, b: Record<string, unknown>) => (b.createdAt as number) - (a.createdAt as number))
}

export async function getRunStatus(runId: string): Promise<unknown> {
  return invokeLambda(awsConfig.functions.getRunStatus, { runId })
}

export async function triggerRun(triggeredBy = 'manual'): Promise<{ runId: string }> {
  return invokeLambda(awsConfig.functions.triggerRun, { triggeredBy })
}

export async function triggerRunForProject(projectId: string, triggeredBy = 'manual'): Promise<{ runId: string }> {
  return invokeLambda(awsConfig.functions.triggerRun, { triggeredBy, projectId })
}

// ── Project Runs ──────────────────────────────────────────────────────────────

export async function listProjectRuns(runId: string): Promise<unknown[]> {
  const ddb = await getDdbClient()
  const result = await ddb.send(new QueryCommand({
    TableName: awsConfig.tables.projectRuns,
    KeyConditionExpression: 'runId = :rid',
    ExpressionAttributeValues: { ':rid': runId },
  }))
  return result.Items ?? []
}

// ── Findings ──────────────────────────────────────────────────────────────────

export async function listFindings(projectId: string, runId?: string): Promise<unknown[]> {
  return invokeLambda<{ findings: unknown[] }>(awsConfig.functions.listFindings, { projectId, runId })
    .then(r => (r as any).findings ?? [])
}

// ── Complex Fix ───────────────────────────────────────────────────────────────

export async function triggerComplexFix(payload: {
  projectId: string
  runId: string
  findingId: string
}): Promise<{ fixRunId: string }> {
  return invokeLambda(awsConfig.functions.triggerComplexFix, payload)
}

export async function getComplexFixRun(fixRunId: string): Promise<unknown | null> {
  const ddb = await getDdbClient()
  const result = await ddb.send(new GetCommand({
    TableName: awsConfig.tables.complexFixRuns,
    Key: { fixRunId },
  }))
  return result.Item ?? null
}

// ── Config ────────────────────────────────────────────────────────────────────

export async function getConfig(): Promise<unknown> {
  return invokeLambda<{ config: unknown }>(awsConfig.functions.getConfig, {})
    .then(r => (r as any).config)
}

export async function updateConfig(updates: Record<string, unknown>): Promise<unknown> {
  return invokeLambda<{ config: unknown }>(awsConfig.functions.updateConfig, { updates })
    .then(r => (r as any).config)
}

// ── Project Management ────────────────────────────────────────────────────────

export async function createProject(project: Record<string, unknown>): Promise<unknown> {
  return invokeLambda<{ project: unknown }>(awsConfig.functions.manageProject, { action: 'create', project })
    .then(r => (r as any).project)
}

export async function updateProject(project: Record<string, unknown>): Promise<unknown> {
  return invokeLambda<{ project: unknown }>(awsConfig.functions.manageProject, { action: 'update', project })
    .then(r => (r as any).project)
}

export async function deleteProject(projectId: string): Promise<void> {
  await invokeLambda(awsConfig.functions.manageProject, { action: 'delete', projectId })
}

export async function toggleProject(projectId: string, disabled: boolean): Promise<unknown> {
  return invokeLambda<{ project: unknown }>(awsConfig.functions.manageProject, { action: 'toggle', projectId, disabled })
    .then(r => (r as any).project)
}

// ── Pipelines ────────────────────────────────────────────────────────────────

export async function deployPipelines(pipelines?: Array<Record<string, unknown> | { projectId: string; repoName: string; branch: string; validationOnly: boolean; deployed?: boolean; lastDeployedAt?: string }>): Promise<{ buildId: string }> {
  return invokeLambda(awsConfig.functions.deployPipelines, { pipelines })
}
