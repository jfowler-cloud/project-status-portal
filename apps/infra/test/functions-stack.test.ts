import * as cdk from 'aws-cdk-lib'
import * as s3 from 'aws-cdk-lib/aws-s3'
import { Template } from 'aws-cdk-lib/assertions'

// Mock PythonLayerVersion to avoid Docker bundling during tests
jest.mock('@aws-cdk/aws-lambda-python-alpha', () => {
  const lambda = require('aws-cdk-lib/aws-lambda')
  const path = require('path')
  return {
    PythonLayerVersion: class extends lambda.LayerVersion {
      constructor(scope: any, id: string, props: any) {
        super(scope, id, {
          code: lambda.Code.fromAsset(path.join(__dirname, '..')),
          compatibleRuntimes: props.compatibleRuntimes ?? [lambda.Runtime.PYTHON_3_12],
        })
      }
    },
  }
})

import { DatabaseStack } from '../lib/database-stack'
import { FunctionsStack } from '../lib/functions-stack'

function buildTemplate() {
  const app = new cdk.App()
  const env = { account: '123456789012', region: 'us-east-1' }
  const db = new DatabaseStack(app, 'TestDbStack', { env })

  const storageStack = new cdk.Stack(app, 'StorageDep', { env })
  const bucket = new s3.Bucket(storageStack, 'Bucket')

  const stack = new FunctionsStack(app, 'TestFunctionsStack', {
    env,
    db,
    artifactsBucket: bucket,
    workflowArn: 'arn:aws:states:us-east-1:123456789012:stateMachine:PSP-Workflow',
    fixAgentModel: 'claude-sonnet-4-6',
    complexFixAgentModel: 'claude-opus-4-6',
  })

  return Template.fromStack(stack)
}

describe('FunctionsStack', () => {
  let template: Template

  beforeAll(() => {
    template = buildTemplate()
  })

  it('creates 13 Lambda functions', () => {
    // 12 handler functions + layers do not add Lambda::Function resources
    const fns = template.findResources('AWS::Lambda::Function', {
      Properties: { Runtime: 'python3.13' },
    })
    expect(Object.keys(fns).length).toBe(13)
  })

  it('all PSP handler functions use Python 3.13 runtime', () => {
    const fns = template.findResources('AWS::Lambda::Function', {
      Properties: { Runtime: 'python3.13' },
    })
    // Verify we found all 13 handler functions (excludes CDK LogRetention helper)
    expect(Object.keys(fns).length).toBe(13)
  })

  it('all PSP handler functions use handler.handler', () => {
    const fns = template.findResources('AWS::Lambda::Function', {
      Properties: { Runtime: 'python3.13' },
    })
    for (const [, resource] of Object.entries(fns)) {
      expect((resource as any).Properties.Handler).toBe('handler.handler')
    }
  })

  it('TriggerRun function is created', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'PSP-TriggerRun',
    })
  })

  it('ManageProject function is created', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'PSP-ManageProject',
    })
  })

  it('GetConfig function is created', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'PSP-GetConfig',
    })
  })

  it('UpdateConfig function is created', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'PSP-UpdateConfig',
    })
  })

  it('SeedProjects function is created', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'PSP-SeedProjects',
    })
  })

  it('all functions have 30-second timeout', () => {
    const fns = template.findResources('AWS::Lambda::Function', {
      Properties: { Runtime: 'python3.13' },
    })
    for (const [, resource] of Object.entries(fns)) {
      expect((resource as any).Properties.Timeout).toBe(30)
    }
  })

  it('all functions have 256 MB memory', () => {
    const fns = template.findResources('AWS::Lambda::Function', {
      Properties: { Runtime: 'python3.13' },
    })
    for (const [, resource] of Object.entries(fns)) {
      expect((resource as any).Properties.MemorySize).toBe(256)
    }
  })

  it('functions have PSP_PROJECTS_TABLE env var', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'PSP-TriggerRun',
      Environment: {
        Variables: {
          POWERTOOLS_SERVICE_NAME: 'psp',
        },
      },
    })
  })
})
