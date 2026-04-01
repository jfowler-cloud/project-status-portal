import * as cdk from 'aws-cdk-lib'
import { Construct } from 'constructs'
import { DatabaseStack } from './database-stack'
import { AuthStack } from './auth-stack'
import { StorageStack } from './storage-stack'
import { FunctionsStack } from './functions-stack'
import { WorkflowStack } from './workflow-stack'

interface DeployStageProps extends cdk.StageProps {
  deploymentTier: string
}

/**
 * CDK Stage that deploys all PSP application stacks.
 * Used by the CDK Pipeline as the deployment target.
 */
export class DeployStage extends cdk.Stage {
  constructor(scope: Construct, id: string, props: DeployStageProps) {
    super(scope, id, props)

    const { deploymentTier } = props

    const tags = {
      Project: 'project-status-portal',
      Environment: deploymentTier,
      ManagedBy: 'cdk',
      CostCenter: 'portfolio',
    }

    const dbStack = new DatabaseStack(this, 'PSP-Database', { tags })
    const authStack = new AuthStack(this, 'PSP-Auth', { tags })
    const storageStack = new StorageStack(this, 'PSP-Storage', { tags })

    const functionsStack = new FunctionsStack(this, 'PSP-Functions', {
      tags,
      db: dbStack,
      artifactsBucket: storageStack.artifactsBucket,
      workflowArn: `arn:aws:states:${cdk.Stack.of(dbStack).region}:${cdk.Stack.of(dbStack).account}:stateMachine:PSP-Workflow`,
      fixAgentModel: 'us.anthropic.claude-haiku-4-5-20251001-v1:0',
      complexFixAgentModel: 'us.anthropic.claude-opus-4-5-20251101-v1:0',
    })
    functionsStack.addDependency(dbStack)
    functionsStack.addDependency(storageStack)

    const workflowStack = new WorkflowStack(this, 'PSP-Workflow', {
      tags,
      artifactsBucket: storageStack.artifactsBucket,
      parseTestResultsFn: functionsStack.parseTestResultsFn,
      writeProjectResultsFn: functionsStack.writeProjectResultsFn,
      aggregateResultsFn: functionsStack.aggregateResultsFn,
      testRunnerTimeout: 15,
      computeType: 'BUILD_GENERAL1_SMALL',
      image: 'aws/codebuild/standard:7.0',
      githubTokenSecretName: 'psp/github-pat',
    })
    workflowStack.addDependency(functionsStack)
    workflowStack.addDependency(storageStack)
  }
}
