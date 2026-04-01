#!/usr/bin/env node
import 'source-map-support/register'
import * as cdk from 'aws-cdk-lib'
import * as events from 'aws-cdk-lib/aws-events'
import * as targets from 'aws-cdk-lib/aws-events-targets'
import * as sqs from 'aws-cdk-lib/aws-sqs'
import { DatabaseStack } from '../lib/database-stack'
import { AuthStack } from '../lib/auth-stack'
import { StorageStack } from '../lib/storage-stack'
import { WorkflowStack } from '../lib/workflow-stack'
import { FunctionsStack } from '../lib/functions-stack'

const app = new cdk.App()

const tier = app.node.tryGetContext('deploymentTier') ?? 'testing'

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

const dbStack = new DatabaseStack(app, 'PSP-Database', { env, tags })
const authStack = new AuthStack(app, 'PSP-Auth', { env, tags })
const storageStack = new StorageStack(app, 'PSP-Storage', { env, tags })

const functionsStack = new FunctionsStack(app, 'PSP-Functions', {
  env,
  tags,
  db: dbStack,
  artifactsBucket: storageStack.artifactsBucket,
  workflowArn: `arn:aws:states:${env.region}:${env.account}:stateMachine:PSP-Workflow`,
  fixAgentModel: 'us.anthropic.claude-haiku-4-5-20251001-v1:0',
  complexFixAgentModel: 'us.anthropic.claude-opus-4-5-20251101-v1:0',
})

functionsStack.addDependency(dbStack)
functionsStack.addDependency(storageStack)

// Optional: cross-account CodeCommit role ARN (deployed in prod account via pipeline.ts)
const codecommitRoleArn = app.node.tryGetContext('codecommitRoleArn') as string | undefined
const prodAccountId = app.node.tryGetContext('prodAccountId') as string | undefined
const testDevAccountId = process.env.CDK_DEFAULT_ACCOUNT

const workflowStack = new WorkflowStack(app, 'PSP-Workflow', {
  env,
  tags,
  artifactsBucket: storageStack.artifactsBucket,
  parseTestResultsFn: functionsStack.parseTestResultsFn,
  writeProjectResultsFn: functionsStack.writeProjectResultsFn,
  aggregateResultsFn: functionsStack.aggregateResultsFn,
  testRunnerTimeout: 15,
  computeType: 'BUILD_GENERAL1_SMALL',
  image: 'aws/codebuild/standard:7.0',
  githubTokenSecretName: 'psp/github-pat',
  codecommitRoleArn,
  prodAccountId,
  testDevAccountId,
})

workflowStack.addDependency(functionsStack)
workflowStack.addDependency(storageStack)

// Wire EventBridge daily schedule -> TriggerRun Lambda (9 AM UTC)
const scheduleDlq = new sqs.Queue(workflowStack, 'ScheduleDLQ', {
  queueName: 'PSP-ScheduleDLQ',
  retentionPeriod: cdk.Duration.days(14),
})
const dailySchedule = new events.Rule(workflowStack, 'DailySchedule', {
  ruleName: 'PSP-DailyRun',
  description: 'Triggers PSP test run daily at 9 AM UTC',
  schedule: events.Schedule.cron({ hour: '9', minute: '0' }),
})
dailySchedule.addTarget(new targets.LambdaFunction(functionsStack.triggerRunFn, {
  event: events.RuleTargetInput.fromObject({ triggeredBy: 'schedule' }),
  deadLetterQueue: scheduleDlq,
  retryAttempts: 2,
}))

// Grant Cognito roles DynamoDB read access for direct browser SDK calls
for (const role of [authStack.userRole, authStack.adminRole]) {
  dbStack.projectsTable.grantReadData(role)
  dbStack.testRunsTable.grantReadData(role)
  dbStack.projectRunsTable.grantReadData(role)
  dbStack.findingsTable.grantReadData(role)
  dbStack.complexFixRunsTable.grantReadData(role)
}

// Grant Cognito authenticated roles invoke access to frontend-facing functions
// Done here (not in FunctionsStack) to avoid a cyclic stack dependency
const invokableFns = [
  functionsStack.triggerRunFn,
  functionsStack.triggerComplexFixFn,
  functionsStack.getRunStatusFn,
  functionsStack.listFindingsFn,
  functionsStack.getConfigFn,
  functionsStack.updateConfigFn,
  functionsStack.manageProjectFn,
  functionsStack.deployPipelinesFn,
]
for (const role of [authStack.userRole, authStack.adminRole]) {
  for (const fn of invokableFns) {
    fn.grantInvoke(role)
  }
}
