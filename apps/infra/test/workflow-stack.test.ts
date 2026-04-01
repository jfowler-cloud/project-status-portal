import * as cdk from 'aws-cdk-lib'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as s3 from 'aws-cdk-lib/aws-s3'
import { Template } from 'aws-cdk-lib/assertions'
import { WorkflowStack } from '../lib/workflow-stack'

function buildTemplate() {
  const app = new cdk.App()
  const env = { account: '123456789012', region: 'us-east-1' }

  // Minimal dependency stubs
  const storageStack = new cdk.Stack(app, 'StorageDep', { env })
  const bucket = new s3.Bucket(storageStack, 'Bucket')

  const fnStack = new cdk.Stack(app, 'FnDep', { env })
  const parseFn = lambda.Function.fromFunctionArn(fnStack, 'ParseFn', 'arn:aws:lambda:us-east-1:123456789012:function:parse')
  const writeFn = lambda.Function.fromFunctionArn(fnStack, 'WriteFn', 'arn:aws:lambda:us-east-1:123456789012:function:write')
  const aggregateFn = lambda.Function.fromFunctionArn(fnStack, 'AggFn', 'arn:aws:lambda:us-east-1:123456789012:function:aggregate')

  const stack = new WorkflowStack(app, 'TestWorkflowStack', {
    env,
    artifactsBucket: bucket,
    parseTestResultsFn: parseFn,
    writeProjectResultsFn: writeFn,
    aggregateResultsFn: aggregateFn,
    testRunnerTimeout: 30,
    computeType: 'BUILD_SMALL',
    image: 'aws/codebuild/standard:7.0',
    githubTokenSecretName: 'psp/github-token',
  })

  return Template.fromStack(stack)
}

describe('WorkflowStack', () => {
  let template: Template

  beforeAll(() => {
    template = buildTemplate()
  })

  it('creates a CodeBuild project named PSP-TestRunner', () => {
    template.hasResourceProperties('AWS::CodeBuild::Project', {
      Name: 'PSP-TestRunner',
    })
  })

  it('CodeBuild project uses the provided image', () => {
    template.hasResourceProperties('AWS::CodeBuild::Project', {
      Environment: {
        Image: 'aws/codebuild/standard:7.0',
      },
    })
  })

  it('creates a Step Functions state machine named PSP-Workflow', () => {
    template.hasResourceProperties('AWS::StepFunctions::StateMachine', {
      StateMachineName: 'PSP-Workflow',
    })
  })

  it('state machine definition includes a Map state for fan-out', () => {
    const machines = template.findResources('AWS::StepFunctions::StateMachine')
    const definitions = Object.values(machines)
      .map((r: any) => JSON.stringify(r.Properties?.DefinitionString ?? r.Properties?.Definition ?? ''))
    const hasMap = definitions.some(d => d.includes('Map') || d.includes('FanOut'))
    expect(hasMap).toBe(true)
  })

  it('outputs WorkflowArn', () => {
    const outputs = template.findOutputs('*')
    expect(Object.keys(outputs).some(k => k.startsWith('WorkflowArn'))).toBe(true)
  })

  it('grants CodeBuild access to the artifacts bucket', () => {
    // Should have an IAM policy allowing S3 access for the CodeBuild role
    const policies = template.findResources('AWS::IAM::Policy')
    const policyDocs = Object.values(policies)
      .map((r: any) => JSON.stringify(r.Properties?.PolicyDocument ?? ''))
    const hasS3 = policyDocs.some(d => d.includes('s3:'))
    expect(hasS3).toBe(true)
  })
})
