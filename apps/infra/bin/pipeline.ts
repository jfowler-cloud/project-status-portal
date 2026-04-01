#!/usr/bin/env node
import 'source-map-support/register'
import * as cdk from 'aws-cdk-lib'
import * as fs from 'fs'
import * as path from 'path'
import { CodeCommitStack } from '../lib/codecommit-stack'
import { PipelineStack } from '../lib/pipeline-stack'

/**
 * Prod account CDK app — config-driven.
 *
 * Reads `config.json` → creates CodeCommit repos + one pipeline per project.
 * To onboard a new project, add it to config.json's `codecommit.pipelines[]`
 * and redeploy:
 *
 *   cd apps/infra
 *   AWS_PROFILE=cdk-deploy-prod npx cdk deploy --all \
 *     -c testDevAccountId=<dev-account-id> \
 *     --app "npx ts-node bin/pipeline.ts"
 */
const app = new cdk.App()

const testDevAccountId = app.node.tryGetContext('testDevAccountId')
if (!testDevAccountId) {
  throw new Error('Context variable "testDevAccountId" is required. Pass -c testDevAccountId=<account-id>')
}

const tier = app.node.tryGetContext('deploymentTier') ?? 'production'

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1',
}

const tags = {
  Project: 'project-status-portal',
  Environment: tier,
  ManagedBy: 'cdk',
  CostCenter: 'portfolio',
}

// Read pipeline config from config.json
const configPath = path.join(__dirname, '..', '..', '..', 'config.json')
const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
const pipelines: Array<{
  projectId: string
  repoName: string
  branch: string
  validationOnly?: boolean
}> = config.codecommit?.pipelines ?? []

if (pipelines.length === 0) {
  throw new Error('No pipelines configured in config.json codecommit.pipelines[]')
}

// Stack 1: CodeCommit repos + cross-account role for all projects
const repoNames = pipelines.map(p => p.repoName)
const codecommitStack = new CodeCommitStack(app, 'PSP-CodeCommit', {
  env,
  tags,
  testDevAccountId,
  repositoryNames: repoNames,
})

// Guardian config
const guardianConfig = config.guardian ?? {}

// One pipeline stack per project
for (const pipeline of pipelines) {
  const repo = codecommitStack.repositories.get(pipeline.repoName)!

  new PipelineStack(app, `Pipeline-${pipeline.projectId}`, {
    env,
    tags,
    projectId: pipeline.projectId,
    repository: repo,
    branch: pipeline.branch,
    deploymentTier: tier,
    validationOnly: pipeline.validationOnly ?? false,
    guardianModel: guardianConfig.model,
    slackWebhookParameter: guardianConfig.slackWebhookParameter,
    buildImageUri: codecommitStack.buildImageRepo.repositoryUri,
  })
}
