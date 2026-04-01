import * as cdk from 'aws-cdk-lib'
import * as codecommit from 'aws-cdk-lib/aws-codecommit'
import * as codebuild from 'aws-cdk-lib/aws-codebuild'
import * as events from 'aws-cdk-lib/aws-events'
import * as targets from 'aws-cdk-lib/aws-events-targets'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as logs from 'aws-cdk-lib/aws-logs'
import * as path from 'path'
import { Construct } from 'constructs'
import {
  CodePipeline,
  CodePipelineSource,
  CodeBuildStep,
  ManualApprovalStep,
  ShellStep,
} from 'aws-cdk-lib/pipelines'

interface PipelineStackProps extends cdk.StackProps {
  /** Unique project identifier (used for naming) */
  projectId: string
  /** CodeCommit repository for this project */
  repository: codecommit.IRepository
  /** Branch that triggers the pipeline */
  branch: string
  /** CDK context tier for deployment */
  deploymentTier: string
  /** If true, only run synth + tests — no deploy (e.g. PSP lives in dev only) */
  validationOnly?: boolean
  /** Bedrock model ID for the deploy guardian agent */
  guardianModel?: string
  /** SSM parameter name for Slack webhook */
  slackWebhookParameter?: string
  /** Custom ECR build image (pre-installed Node, Python, uv, pnpm, cdk, Playwright) */
  buildImageUri?: string
}

/**
 * Generic self-mutating CDK Pipeline for any portfolio project.
 *
 * Two modes:
 *   - validationOnly: Source -> Synth -> SelfMutate -> Tests
 *   - full:           Source -> Synth -> SelfMutate -> Tests -> Guardian -> [ManualApproval] -> Deploy -> DeployFrontend
 *
 * The Deploy Guardian agent runs `cdk diff`, analyzes changes via a Strands agent,
 * and writes a verdict to SSM. An auto-approver Lambda reads the verdict and
 * auto-approves the ManualApproval if safe, or sends a Slack notification and
 * waits for human approval if rejected.
 */
export class PipelineStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: PipelineStackProps) {
    super(scope, id, props)

    const {
      projectId, repository, branch, deploymentTier, validationOnly,
      guardianModel = 'us.anthropic.claude-opus-4-5-20251101-v1:0',
      slackWebhookParameter = 'psp/slack-webhook-url',
      buildImageUri,
    } = props

    // Use custom ECR image if provided, otherwise fall back to managed image
    const buildImage = buildImageUri
      ? codebuild.LinuxBuildImage.fromEcrRepository(
          cdk.aws_ecr.Repository.fromRepositoryName(this, 'BuildImage', buildImageUri.split('/').pop()!.split(':')[0]),
        )
      : codebuild.LinuxBuildImage.STANDARD_7_0

    // Skip install commands when custom image already has everything pre-installed
    const hasCustomImage = !!buildImageUri

    const source = CodePipelineSource.codeCommit(repository, branch)

    // Synth: every project follows the same mono-repo layout (apps/infra/)
    const synthStep = new ShellStep('Synth', {
      input: source,
      commands: [
        'cd apps/infra',
        'npm ci',
        'npx cdk synth -c deploymentTier=' + deploymentTier,
      ],
      primaryOutputDirectory: 'apps/infra/cdk.out',
    })

    // Self-mutation disabled: the pipeline definition lives in the PSP repo,
    // not in each project's repo. Pipeline updates are applied by redeploying
    // from PSP: AWS_PROFILE=cdk-deploy-prod npx cdk deploy --all --app "npx ts-node bin/pipeline.ts"
    const pipeline = new CodePipeline(this, 'Pipeline', {
      pipelineName: `${projectId}-pipeline`,
      selfMutation: false,
      synth: synthStep,
    })

    // Test step: runs all project tests (same mono-repo conventions)
    const testStep = new CodeBuildStep('RunTests', {
      input: source,
      installCommands: hasCustomImage ? [] : [
        'pip install uv --quiet',
        'npm install -g pnpm --quiet',
      ],
      commands: [
        'if [ -d "apps/agents" ]; then cd apps/agents && uv sync --quiet && uv run pytest tests/ --cov=. -q && cd ../..; fi',
        'if [ -d "apps/functions" ]; then cd apps/functions && uv sync --quiet && uv run pytest tests/ --cov=. -q && cd ../..; fi',
        'if [ -d "apps/backend" ]; then cd apps/backend && uv sync --quiet && uv run pytest tests/ --cov=. -q && cd ../..; fi',
        // pnpm monorepos: install from root; npm projects: install in apps/web
        'if [ -d "apps/web" ]; then if [ -f "pnpm-lock.yaml" ]; then pnpm install --frozen-lockfile --quiet && cd apps/web && pnpm test:coverage && cd ../..; else cd apps/web && npm ci --quiet && npm run test:coverage && cd ../..; fi; fi',
        'cd apps/infra && npm ci --quiet && npm test',
      ],
      buildEnvironment: {
        buildImage,
        computeType: codebuild.ComputeType.MEDIUM,
      },
    })

    if (validationOnly) {
      // Validation-only: just run tests, no deploy
      pipeline.addWave('Validate', {
        pre: [testStep],
      })
    } else {
      // Full pipeline: Tests -> Guardian -> [ManualApproval] -> Deploy -> DeployFrontend

      // --- Deploy Guardian: AI-powered pre-deploy safety analysis ---
      // The guardian agent code lives in the PSP repo (project-status-portal),
      // not in each project's repo. Clone PSP from CodeCommit to get the agent,
      // then run cdk diff against the project's stacks.
      const guardianStep = new CodeBuildStep('DeployGuardian', {
        input: source,
        installCommands: hasCustomImage ? [] : [
          'pip install uv git-remote-codecommit --quiet',
          'npm install -g aws-cdk --quiet',
        ],
        commands: [
          // Clone PSP agents from CodeCommit (same account, no cross-account role needed)
          'git clone --depth 1 codecommit::us-east-1://project-status-portal /tmp/psp',
          'cd /tmp/psp/apps/agents && uv sync --quiet',
          // CODEBUILD_SRC_DIR points to the project source (set by CodePipeline)
          'cd /tmp/psp/apps/agents && uv run python deploy_guardian/deploy_guardian.py',
        ],
        env: {
          PROJECT_ID: projectId,
          DEPLOYMENT_TIER: deploymentTier,
          GUARDIAN_MODEL: guardianModel,
        },
        buildEnvironment: {
          buildImage,
          computeType: codebuild.ComputeType.MEDIUM,
        },
        rolePolicyStatements: [
          // CodeCommit clone to fetch PSP agent code
          new iam.PolicyStatement({
            actions: ['codecommit:GitPull', 'codecommit:GetRepository', 'codecommit:GetBranch'],
            resources: ['arn:aws:codecommit:*:*:project-status-portal'],
          }),
          // Bedrock for Strands agent
          new iam.PolicyStatement({
            actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
            resources: ['*'],
          }),
          // CloudFormation read for stack inspection
          new iam.PolicyStatement({
            actions: [
              'cloudformation:DescribeStacks',
              'cloudformation:ListStackResources',
              'cloudformation:GetTemplate',
            ],
            resources: ['*'],
          }),
          // SSM write for verdict
          new iam.PolicyStatement({
            actions: ['ssm:PutParameter', 'ssm:GetParameter', 'ssm:DeleteParameter'],
            resources: [`arn:aws:ssm:*:*:parameter/psp/guardian/${projectId}/*`],
          }),
          // CDK diff needs sts:AssumeRole for CDK roles
          new iam.PolicyStatement({
            actions: ['sts:AssumeRole'],
            resources: ['arn:aws:iam::*:role/cdk-*'],
          }),
        ],
      })

      const approvalStep = new ManualApprovalStep('DeployApproval', {
        comment: `Deploy Guardian analysis complete for ${projectId}. Check Slack for verdict details.`,
      })

      // Ensure approval runs after guardian
      approvalStep.addStepDependency(guardianStep)

      const deployStep = new CodeBuildStep('Deploy', {
        input: source,
        commands: [
          'cd apps/infra',
          'npm ci',
          `npx cdk deploy --all --require-approval never -c deploymentTier=${deploymentTier}`,
        ],
        buildEnvironment: {
          buildImage,
          computeType: codebuild.ComputeType.MEDIUM,
        },
        rolePolicyStatements: [
          new iam.PolicyStatement({
            actions: ['sts:AssumeRole'],
            resources: ['arn:aws:iam::*:role/cdk-*'],
          }),
        ],
      })

      // Frontend deploy: build web app, sync to S3, invalidate CloudFront
      const deployFrontendStep = new CodeBuildStep('DeployFrontend', {
        input: source,
        installCommands: hasCustomImage ? [] : ['n 20'],
        commands: [
          'if [ ! -d "apps/web" ]; then echo "No apps/web — skipping frontend deploy"; exit 0; fi',
          'if [ ! -f "deploy-frontend.sh" ]; then echo "No deploy-frontend.sh — skipping frontend deploy"; exit 0; fi',
          'bash deploy-frontend.sh',
        ],
        buildEnvironment: {
          buildImage,
          computeType: codebuild.ComputeType.MEDIUM,
        },
        rolePolicyStatements: [
          new iam.PolicyStatement({
            actions: ['cloudformation:DescribeStacks', 'cloudformation:ListStackResources'],
            resources: ['*'],
          }),
          new iam.PolicyStatement({
            actions: ['s3:PutObject', 's3:DeleteObject', 's3:ListBucket', 's3:GetBucketLocation'],
            resources: ['arn:aws:s3:::*'],
          }),
          new iam.PolicyStatement({
            actions: ['cloudfront:CreateInvalidation', 'cloudfront:ListDistributions'],
            resources: ['*'],
          }),
        ],
      })

      pipeline.addWave('Test', { pre: [testStep] })
      pipeline.addWave('Guardian', { pre: [guardianStep, approvalStep] })
      pipeline.addWave('Deploy', { post: [deployStep] })
      pipeline.addWave('DeployFrontend', { post: [deployFrontendStep] })

      // --- Auto-Approver Lambda: event-driven approval based on guardian verdict ---
      // Must call buildPipeline() to access the underlying L2 pipeline for EventBridge
      pipeline.buildPipeline()

      const autoApproverFn = new lambda.Function(this, 'GuardianAutoApprover', {
        functionName: `${projectId}-guardian-auto-approver`,
        runtime: lambda.Runtime.PYTHON_3_13,
        architecture: lambda.Architecture.ARM_64,
        handler: 'index.handler',
        code: lambda.Code.fromAsset(path.join(__dirname, '..', 'lambda', 'guardian-auto-approver')),
        timeout: cdk.Duration.seconds(30),
        memorySize: 128,
        environment: {
          SLACK_WEBHOOK_PARAMETER: slackWebhookParameter,
        },
        logRetention: logs.RetentionDays.ONE_WEEK,
      })

      // Permissions for the auto-approver
      // PutApprovalResult requires stage/action-level ARN, so use wildcard suffix
      autoApproverFn.addToRolePolicy(new iam.PolicyStatement({
        actions: ['codepipeline:GetPipelineState', 'codepipeline:PutApprovalResult'],
        resources: [
          pipeline.pipeline.pipelineArn,
          `${pipeline.pipeline.pipelineArn}/*`,
        ],
      }))
      autoApproverFn.addToRolePolicy(new iam.PolicyStatement({
        actions: ['ssm:GetParameter', 'ssm:DeleteParameter'],
        resources: [`arn:aws:ssm:*:*:parameter/psp/guardian/${projectId}/*`],
      }))
      autoApproverFn.addToRolePolicy(new iam.PolicyStatement({
        actions: ['ssm:GetParameter'],
        resources: [`arn:aws:ssm:*:*:parameter/${slackWebhookParameter}`],
      }))

      // EventBridge rule: fires when the ManualApproval action enters STARTED state
      new events.Rule(this, 'GuardianApprovalRule', {
        ruleName: `${projectId}-guardian-approval`,
        eventPattern: {
          source: ['aws.codepipeline'],
          detailType: ['CodePipeline Action Execution State Change'],
          detail: {
            pipeline: [pipeline.pipeline.pipelineName],
            type: {
              category: ['Approval'],
            },
            state: ['STARTED'],
          },
        },
        targets: [new targets.LambdaFunction(autoApproverFn)],
      })
    }
  }
}
