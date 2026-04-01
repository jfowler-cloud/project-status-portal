import * as cdk from 'aws-cdk-lib'
import * as sfn from 'aws-cdk-lib/aws-stepfunctions'
import * as tasks from 'aws-cdk-lib/aws-stepfunctions-tasks'
import * as codebuild from 'aws-cdk-lib/aws-codebuild'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as s3 from 'aws-cdk-lib/aws-s3'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as ssm from 'aws-cdk-lib/aws-ssm'
import { Construct } from 'constructs'
import * as path from 'path'

interface WorkflowStackProps extends cdk.StackProps {
  artifactsBucket: s3.Bucket
  parseTestResultsFn: lambda.IFunction
  writeProjectResultsFn: lambda.IFunction
  aggregateResultsFn: lambda.IFunction
  testRunnerTimeout: number   // minutes
  computeType: string
  image: string
  githubTokenSecretName: string
  /** Cross-account role ARN for CodeCommit access (optional, enables codecommit source) */
  codecommitRoleArn?: string
  /** Prod account ID for cross-account pipeline deployment */
  prodAccountId?: string
  /** Test/dev account ID passed to pipeline.ts as context */
  testDevAccountId?: string
}

export class WorkflowStack extends cdk.Stack {
  public readonly stateMachineArn: string
  public readonly deployPipelinesProject?: codebuild.Project

  constructor(scope: Construct, id: string, props: WorkflowStackProps) {
    super(scope, id, props)

    const {
      artifactsBucket,
      parseTestResultsFn,
      writeProjectResultsFn,
      aggregateResultsFn,
      testRunnerTimeout,
      computeType,
      image,
      githubTokenSecretName,
      codecommitRoleArn,
      prodAccountId,
      testDevAccountId,
    } = props

    // ── CodeBuild project for running tests ───────────────────────────────────
    const testRunnerProject = new codebuild.Project(this, 'TestRunnerProject', {
      projectName: 'PSP-TestRunner',
      buildSpec: codebuild.BuildSpec.fromAsset(path.join(__dirname, '../../codebuild/test-runner-buildspec.yml')),
      environment: {
        buildImage: codebuild.LinuxBuildImage.fromCodeBuildImageId(image),
        computeType: codebuild.ComputeType[computeType.replace('BUILD_', '') as keyof typeof codebuild.ComputeType]
          ?? codebuild.ComputeType.SMALL,
        environmentVariables: {
          ARTIFACTS_BUCKET: { value: artifactsBucket.bucketName },
          GITHUB_TOKEN_SECRET: { value: githubTokenSecretName },
          ...(codecommitRoleArn ? {
            CODECOMMIT_ROLE_ARN: { value: codecommitRoleArn },
          } : {}),
        },
      },
      timeout: cdk.Duration.minutes(testRunnerTimeout),
    })

    // Grant cross-account assume role for CodeCommit access
    if (codecommitRoleArn) {
      testRunnerProject.addToRolePolicy(new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: [codecommitRoleArn],
      }))
    }

    // Allow CodeBuild to fetch GitHub token from Secrets Manager at runtime
    testRunnerProject.addToRolePolicy(new iam.PolicyStatement({
      actions: ['secretsmanager:GetSecretValue'],
      resources: [`arn:aws:secretsmanager:${this.region}:${this.account}:secret:${githubTokenSecretName}*`],
    }))

    artifactsBucket.grantReadWrite(testRunnerProject)

    // ── Step Functions tasks ──────────────────────────────────────────────────

    // 1. Start CodeBuild for one project
    const startBuild = new tasks.CodeBuildStartBuild(this, 'RunTests', {
      project: testRunnerProject,
      integrationPattern: sfn.IntegrationPattern.RUN_JOB,
      environmentVariablesOverride: {
        PROJECT_ID: {
          type: codebuild.BuildEnvironmentVariableType.PLAINTEXT,
          value: sfn.JsonPath.stringAt('$.projectId'),
        },
        GITHUB_REPO: {
          type: codebuild.BuildEnvironmentVariableType.PLAINTEXT,
          value: sfn.JsonPath.stringAt('$.githubRepo'),
        },
        BRANCH: {
          type: codebuild.BuildEnvironmentVariableType.PLAINTEXT,
          value: sfn.JsonPath.stringAt('$.branch'),
        },
        RUN_ID: {
          type: codebuild.BuildEnvironmentVariableType.PLAINTEXT,
          value: sfn.JsonPath.stringAt('$.runId'),
        },
        SOURCE_TYPE: {
          type: codebuild.BuildEnvironmentVariableType.PLAINTEXT,
          value: sfn.JsonPath.stringAt('$.sourceType'),
        },
        CODECOMMIT_REPO: {
          type: codebuild.BuildEnvironmentVariableType.PLAINTEXT,
          value: sfn.JsonPath.stringAt('$.codecommitRepo'),
        },
        CODECOMMIT_REGION: {
          type: codebuild.BuildEnvironmentVariableType.PLAINTEXT,
          value: sfn.JsonPath.stringAt('$.codecommitRegion'),
        },
      },
      resultPath: '$.buildResult',
    })

    // 2. Parse test results
    const parseResults = new tasks.LambdaInvoke(this, 'ParseTestResults', {
      lambdaFunction: parseTestResultsFn,
      payload: sfn.TaskInput.fromObject({
        projectId: sfn.JsonPath.stringAt('$.projectId'),
        runId: sfn.JsonPath.stringAt('$.runId'),
        buildId: sfn.JsonPath.stringAt('$.buildResult.Build.Id'),
        previousCoverage: sfn.JsonPath.numberAt('$.previousCoverage'),
      }),
      resultPath: '$.parseResult',
    })

    // 3. Write project results back to Projects table
    const writeResults = new tasks.LambdaInvoke(this, 'WriteProjectResults', {
      lambdaFunction: writeProjectResultsFn,
      payload: sfn.TaskInput.fromObject({
        projectId: sfn.JsonPath.stringAt('$.projectId'),
        runId: sfn.JsonPath.stringAt('$.runId'),
        status: sfn.JsonPath.stringAt('$.parseResult.Payload.status'),
        overallCoverage: sfn.JsonPath.numberAt('$.parseResult.Payload.overallCoverage'),
        findingsCount: sfn.JsonPath.numberAt('$.parseResult.Payload.findingsCount'),
      }),
      resultPath: '$.writeResult',
    })

    // Handle setup failure (CodeBuild failed before tests ran)
    const handleSetupFailure = new tasks.LambdaInvoke(this, 'HandleSetupFailure', {
      lambdaFunction: writeProjectResultsFn,
      payload: sfn.TaskInput.fromObject({
        projectId: sfn.JsonPath.stringAt('$.projectId'),
        runId: sfn.JsonPath.stringAt('$.runId'),
        status: 'SETUP_FAILURE',
        findingsCount: 0,
      }),
      resultPath: '$.writeResult',
    })

    // Per-project branch: run → parse → write, with setup failure catch
    const perProjectFlow = startBuild
      .addCatch(handleSetupFailure, { errors: ['States.ALL'], resultPath: '$.error' })
      .next(parseResults)
      .next(writeResults)

    // 4. Fan-out: Map over all projects in parallel
    const fanOut = new sfn.Map(this, 'FanOutProjects', {
      itemsPath: sfn.JsonPath.stringAt('$.projects'),
      parameters: {
        projectId: sfn.JsonPath.stringAt('$$.Map.Item.Value.projectId'),
        githubRepo: sfn.JsonPath.stringAt('$$.Map.Item.Value.githubRepo'),
        branch: sfn.JsonPath.stringAt('$$.Map.Item.Value.branch'),
        sourceType: sfn.JsonPath.stringAt('$$.Map.Item.Value.sourceType'),
        codecommitRepo: sfn.JsonPath.stringAt('$$.Map.Item.Value.codecommitRepo'),
        codecommitRegion: sfn.JsonPath.stringAt('$$.Map.Item.Value.codecommitRegion'),
        runId: sfn.JsonPath.stringAt('$.runId'),
        previousCoverage: 0,
      },
      maxConcurrency: 10,
      resultPath: '$.mapResults',
    })
    fanOut.itemProcessor(perProjectFlow)

    // 5. Aggregate results into the top-level TestRun record
    const aggregate = new tasks.LambdaInvoke(this, 'AggregateResults', {
      lambdaFunction: aggregateResultsFn,
      payload: sfn.TaskInput.fromObject({
        runId: sfn.JsonPath.stringAt('$.runId'),
      }),
    })

    const definition = fanOut.next(aggregate)

    const stateMachine = new sfn.StateMachine(this, 'Workflow', {
      stateMachineName: 'PSP-Workflow',
      definitionBody: sfn.DefinitionBody.fromChainable(definition),
      timeout: cdk.Duration.hours(2),
    })

    // Allow Step Functions to start CodeBuild builds
    stateMachine.role.addToPrincipalPolicy(new iam.PolicyStatement({
      actions: ['codebuild:StartBuild', 'codebuild:BatchGetBuilds', 'codebuild:StopBuild'],
      resources: [testRunnerProject.projectArn],
    }))

    this.stateMachineArn = stateMachine.stateMachineArn
    new cdk.CfnOutput(this, 'WorkflowArn', { value: stateMachine.stateMachineArn })

    // ── CodeBuild project for deploying pipeline stacks to prod ──────────────
    if (prodAccountId && codecommitRoleArn && testDevAccountId) {
      const prodDeployRoleArn = `arn:aws:iam::${prodAccountId}:role/cdk-hnb659fds-deploy-role-${prodAccountId}-us-east-1`
      const deployPipelines = new codebuild.Project(this, 'DeployPipelinesProject', {
        projectName: 'PSP-DeployPipelines',
        buildSpec: codebuild.BuildSpec.fromObject({
          version: '0.2',
          phases: {
            install: {
              'runtime-versions': { nodejs: 20 },
              commands: [
                'npm install -g aws-cdk',
                'pip install git-remote-codecommit --quiet',
              ],
            },
            pre_build: {
              commands: [
                // Assume cross-account role to clone from prod CodeCommit
                'CLONE_CREDS=$(aws sts assume-role --role-arn "$CODECOMMIT_ROLE_ARN" --role-session-name psp-clone --query Credentials --output json)',
                'export AWS_ACCESS_KEY_ID=$(echo "$CLONE_CREDS" | python3 -c "import sys,json; print(json.load(sys.stdin)[\'AccessKeyId\'])")',
                'export AWS_SECRET_ACCESS_KEY=$(echo "$CLONE_CREDS" | python3 -c "import sys,json; print(json.load(sys.stdin)[\'SecretAccessKey\'])")',
                'export AWS_SESSION_TOKEN=$(echo "$CLONE_CREDS" | python3 -c "import sys,json; print(json.load(sys.stdin)[\'SessionToken\'])")',
                'git clone codecommit::us-east-1://project-status-portal /tmp/psp',
                // Reset creds back to CodeBuild role for the build phase
                'unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN',
                'cd /tmp/psp',
                // Merge selected pipelines into config.json (preserves existing pipelines)
                'python3 -c "\nimport json, os\nconfig = json.load(open(\'config.json\'))\noverlay = json.loads(os.environ[\'PIPELINE_CONFIG\'])\nexisting = {p[\'projectId\']: p for p in (config.get(\'codecommit\', {}).get(\'pipelines\') or [])}\nnew_pipes = overlay.get(\'codecommit\', {}).get(\'pipelines\') or []\nfor p in new_pipes:\n    existing[p[\'projectId\']] = p\nconfig.setdefault(\'codecommit\', {})[\'pipelines\'] = list(existing.values())\njson.dump(config, open(\'config.json\', \'w\'), indent=4)\nprint(\'Merged\', len(new_pipes), \'pipeline(s) into config.json (\' + str(len(existing)) + \' total)\')\n"',
              ],
            },
            build: {
              commands: [
                'cd /tmp/psp/apps/infra',
                'npm ci',
                // Assume cross-account role into prod for CDK deploy
                'CREDS=$(aws sts assume-role --role-arn "$PROD_ROLE_ARN" --role-session-name psp-deploy-pipelines --query Credentials --output json)',
                'export AWS_ACCESS_KEY_ID=$(echo "$CREDS" | python3 -c "import sys,json; print(json.load(sys.stdin)[\'AccessKeyId\'])")',
                'export AWS_SECRET_ACCESS_KEY=$(echo "$CREDS" | python3 -c "import sys,json; print(json.load(sys.stdin)[\'SecretAccessKey\'])")',
                'export AWS_SESSION_TOKEN=$(echo "$CREDS" | python3 -c "import sys,json; print(json.load(sys.stdin)[\'SessionToken\'])")',
                'npx cdk deploy --all --require-approval never -c testDevAccountId=$TEST_DEV_ACCOUNT_ID --app "npx ts-node bin/pipeline.ts"',
              ],
            },
          },
        }),
        environment: {
          buildImage: codebuild.LinuxBuildImage.STANDARD_7_0,
          computeType: codebuild.ComputeType.SMALL,
          environmentVariables: {
            PROD_ACCOUNT_ID: { value: prodAccountId },
            PROD_ROLE_ARN: { value: prodDeployRoleArn },
            TEST_DEV_ACCOUNT_ID: { value: testDevAccountId },
            CODECOMMIT_ROLE_ARN: { value: codecommitRoleArn },
            PIPELINE_CONFIG: { value: '{}' },
          },
        },
        timeout: cdk.Duration.minutes(15),
      })

      // Allow assuming prod CDK roles for deploy
      deployPipelines.addToRolePolicy(new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: [
          `arn:aws:iam::${prodAccountId}:role/cdk-*`,
          prodDeployRoleArn,
        ],
      }))

      // Allow cloning from CodeCommit (in dev account, repo mirrored)
      deployPipelines.addToRolePolicy(new iam.PolicyStatement({
        actions: ['codecommit:GitPull', 'codecommit:GetRepository', 'codecommit:ListRepositories'],
        resources: [`arn:aws:codecommit:*:*:project-status-portal`],
      }))

      // If cross-account CodeCommit, allow assuming the role
      if (codecommitRoleArn) {
        deployPipelines.addToRolePolicy(new iam.PolicyStatement({
          actions: ['sts:AssumeRole'],
          resources: [codecommitRoleArn],
        }))
      }

      this.deployPipelinesProject = deployPipelines
    }
  }
}
