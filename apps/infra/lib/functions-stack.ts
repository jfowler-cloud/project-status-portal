import * as cdk from 'aws-cdk-lib'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as logs from 'aws-cdk-lib/aws-logs'
import * as s3 from 'aws-cdk-lib/aws-s3'
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch'
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions'
import * as sns from 'aws-cdk-lib/aws-sns'
import * as budgets from 'aws-cdk-lib/aws-budgets'
import { PythonLayerVersion } from '@aws-cdk/aws-lambda-python-alpha'
import { Construct } from 'constructs'
import { DatabaseStack } from './database-stack'
import * as path from 'path'

interface FunctionsStackProps extends cdk.StackProps {
  db: DatabaseStack
  artifactsBucket: s3.Bucket
  workflowArn: string
  fixAgentModel: string
  complexFixAgentModel: string
}

export class FunctionsStack extends cdk.Stack {
  public readonly triggerRunFn: lambda.Function
  public readonly triggerComplexFixFn: lambda.Function
  public readonly parseTestResultsFn: lambda.Function
  public readonly writeProjectResultsFn: lambda.Function
  public readonly getRunStatusFn: lambda.Function
  public readonly listFindingsFn: lambda.Function
  public readonly aggregateResultsFn: lambda.Function
  public readonly slackNotifyFn: lambda.Function
  public readonly seedProjectsFn: lambda.Function
  public readonly getConfigFn: lambda.Function
  public readonly updateConfigFn: lambda.Function
  public readonly manageProjectFn: lambda.Function
  public readonly deployPipelinesFn: lambda.Function

  constructor(scope: Construct, id: string, props: FunctionsStackProps) {
    super(scope, id, props)

    const { db, artifactsBucket, workflowArn, fixAgentModel, complexFixAgentModel } = props

    // ── Layers (built by CDK PythonLayerVersion via Docker at deploy time) ────
    const sharedLayer = new PythonLayerVersion(this, 'SharedLayer', {
      entry: path.join(__dirname, '..', 'layers', 'shared'),
      compatibleRuntimes: [lambda.Runtime.PYTHON_3_13],
      compatibleArchitectures: [lambda.Architecture.ARM_64],
      description: 'PSP shared utilities — pydantic-settings, powertools, xray',
    })

    const agentsLayer = new PythonLayerVersion(this, 'AgentsLayer', {
      entry: path.join(__dirname, '..', 'layers', 'agents'),
      compatibleRuntimes: [lambda.Runtime.PYTHON_3_13],
      compatibleArchitectures: [lambda.Architecture.ARM_64],
      description: 'PSP strands-agents core',
    })

    const commonEnv = {
      PSP_PROJECTS_TABLE: db.projectsTable.tableName,
      PSP_TEST_RUNS_TABLE: db.testRunsTable.tableName,
      PSP_PROJECT_RUNS_TABLE: db.projectRunsTable.tableName,
      PSP_FINDINGS_TABLE: db.findingsTable.tableName,
      PSP_COMPLEX_FIX_RUNS_TABLE: db.complexFixRunsTable.tableName,
      PSP_CONFIG_TABLE: db.configTable.tableName,
      ARTIFACTS_BUCKET: artifactsBucket.bucketName,
      WORKFLOW_ARN: workflowArn,
      FIX_AGENT_MODEL: fixAgentModel,
      COMPLEX_FIX_AGENT_MODEL: complexFixAgentModel,
      POWERTOOLS_SERVICE_NAME: 'psp',
      POWERTOOLS_METRICS_NAMESPACE: 'PSP',
    }

    const makeFn = (id: string, handlerDir: string, extraEnv: Record<string, string> = {}, extraLayers: lambda.ILayerVersion[] = []) =>
      new lambda.Function(this, id, {
        functionName: `PSP-${id}`,
        runtime: lambda.Runtime.PYTHON_3_13,
        architecture: lambda.Architecture.ARM_64,
        handler: 'handler.handler',
        code: lambda.Code.fromAsset(path.join(__dirname, `../../functions/${handlerDir}`)),
        layers: [sharedLayer, ...extraLayers],
        environment: { ...commonEnv, ...extraEnv },
        logRetention: logs.RetentionDays.ONE_WEEK,
        timeout: cdk.Duration.seconds(30),
        memorySize: 256,
      })

    this.triggerRunFn = makeFn('TriggerRun', 'trigger_run')
    this.triggerComplexFixFn = makeFn('TriggerComplexFix', 'trigger_complex_fix')

    this.parseTestResultsFn = makeFn('ParseTestResults', 'parse_test_results')
    this.writeProjectResultsFn = makeFn('WriteProjectResults', 'write_project_results')
    this.getRunStatusFn = makeFn('GetRunStatus', 'get_run_status')
    this.listFindingsFn = makeFn('ListFindings', 'list_findings')
    this.aggregateResultsFn = makeFn('AggregateResults', 'aggregate_results')
    this.slackNotifyFn = makeFn('SlackNotify', 'slack_notify')
    this.seedProjectsFn = makeFn('SeedProjects', 'seed_projects')
    this.getConfigFn = makeFn('GetConfig', 'get_config')
    this.updateConfigFn = makeFn('UpdateConfig', 'update_config')
    this.manageProjectFn = makeFn('ManageProject', 'manage_project')
    this.deployPipelinesFn = makeFn('DeployPipelines', 'deploy_pipelines')

    // Grant DynamoDB permissions
    const allFns = [
      this.triggerRunFn, this.triggerComplexFixFn, this.parseTestResultsFn,
      this.writeProjectResultsFn, this.getRunStatusFn, this.listFindingsFn,
      this.aggregateResultsFn, this.slackNotifyFn, this.seedProjectsFn,
      this.getConfigFn, this.updateConfigFn, this.manageProjectFn,
      this.deployPipelinesFn,
    ]
    for (const fn of allFns) {
      db.projectsTable.grantReadWriteData(fn)
      db.testRunsTable.grantReadWriteData(fn)
      db.projectRunsTable.grantReadWriteData(fn)
      db.findingsTable.grantReadWriteData(fn)
      db.complexFixRunsTable.grantReadWriteData(fn)
      db.configTable.grantReadWriteData(fn)
    }

    artifactsBucket.grantRead(this.parseTestResultsFn)
    this.triggerRunFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['states:StartExecution', 'states:ListExecutions'],
      resources: [workflowArn],
    }))
    this.triggerComplexFixFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['codebuild:StartBuild'],
      resources: [`arn:aws:codebuild:${this.region}:${this.account}:project/PSP-ComplexFixAgent`],
    }))
    this.slackNotifyFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['ssm:GetParameter'],
      resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter/psp/*`],
    }))
    this.deployPipelinesFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['codebuild:StartBuild'],
      resources: [`arn:aws:codebuild:${this.region}:${this.account}:project/PSP-DeployPipelines`],
    }))

    // ── CloudWatch Alarms ─────────────────────────────────────────────────────
    const alarmTopic = new sns.Topic(this, 'AlarmTopic', {
      topicName: 'PSP-Alarms',
    })

    for (const fn of allFns) {
      // Error rate alarm: any errors in 5-minute window
      fn.metricErrors({ period: cdk.Duration.minutes(5) })
        .createAlarm(this, `${fn.node.id}ErrorAlarm`, {
          alarmName: `PSP-${fn.node.id}-Errors`,
          threshold: 1,
          evaluationPeriods: 1,
          treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
          alarmDescription: `Lambda errors for PSP-${fn.node.id}`,
        })
        .addAlarmAction(new cwActions.SnsAction(alarmTopic))

      // P99 duration alarm: > 80% of 30s timeout = 24s
      fn.metricDuration({ statistic: 'p99', period: cdk.Duration.minutes(5) })
        .createAlarm(this, `${fn.node.id}DurationAlarm`, {
          alarmName: `PSP-${fn.node.id}-P99Duration`,
          threshold: 24000, // 24s in ms
          evaluationPeriods: 3,
          treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
          alarmDescription: `P99 duration > 80% of timeout for PSP-${fn.node.id}`,
        })
        .addAlarmAction(new cwActions.SnsAction(alarmTopic))
    }

    // DynamoDB throttle alarms
    for (const [name, table] of Object.entries({
      Projects: db.projectsTable,
      TestRuns: db.testRunsTable,
      ProjectRuns: db.projectRunsTable,
      Findings: db.findingsTable,
      Config: db.configTable,
    })) {
      table.metric('SystemErrors', { period: cdk.Duration.minutes(1) })
        .createAlarm(this, `${name}ThrottleAlarm`, {
          alarmName: `PSP-DynamoDB-${name}-Throttles`,
          threshold: 1,
          evaluationPeriods: 1,
          treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        })
        .addAlarmAction(new cwActions.SnsAction(alarmTopic))
    }

    // ── Cost Budget ($25/mo, alert at 80%) ────────────────────────────────────
    new budgets.CfnBudget(this, 'MonthlyBudget', {
      budget: {
        budgetName: 'project-status-portal-monthly',
        budgetLimit: { amount: 25, unit: 'USD' },
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        costFilters: { TagKeyValue: ['user:Project$project-status-portal'] },
      },
      notificationsWithSubscribers: [{
        notification: {
          comparisonOperator: 'GREATER_THAN',
          notificationType: 'ACTUAL',
          threshold: 80,
          thresholdType: 'PERCENTAGE',
        },
        subscribers: [{ address: alarmTopic.topicArn, subscriptionType: 'SNS' }],
      }],
    })
  }
}
