import * as cdk from 'aws-cdk-lib'
import { Template, Match } from 'aws-cdk-lib/assertions'
import { DatabaseStack } from '../lib/database-stack'

describe('DatabaseStack', () => {
  let template: Template

  beforeAll(() => {
    const app = new cdk.App()
    const stack = new DatabaseStack(app, 'TestDatabaseStack')
    template = Template.fromStack(stack)
  })

  it('creates exactly 6 DynamoDB tables', () => {
    template.resourceCountIs('AWS::DynamoDB::Table', 6)
  })

  it('all tables use PAY_PER_REQUEST billing', () => {
    template.allResourcesProperties('AWS::DynamoDB::Table', {
      BillingMode: 'PAY_PER_REQUEST',
    })
  })

  it('Projects table has correct name and partition key', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'PSP-Projects',
      KeySchema: [{ AttributeName: 'projectId', KeyType: 'HASH' }],
    })
  })

  it('TestRuns table has correct partition key', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'PSP-TestRuns',
      KeySchema: [{ AttributeName: 'runId', KeyType: 'HASH' }],
    })
  })

  it('ProjectRuns table has composite key', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'PSP-ProjectRuns',
      KeySchema: Match.arrayWith([
        { AttributeName: 'runId', KeyType: 'HASH' },
        { AttributeName: 'projectId', KeyType: 'RANGE' },
      ]),
    })
  })

  it('Findings table has RunProjectIndex GSI', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'PSP-Findings',
      GlobalSecondaryIndexes: Match.arrayWith([
        Match.objectLike({ IndexName: 'RunProjectIndex' }),
      ]),
    })
  })

  it('Findings table has ProjectIndex GSI', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'PSP-Findings',
      GlobalSecondaryIndexes: Match.arrayWith([
        Match.objectLike({ IndexName: 'ProjectIndex' }),
      ]),
    })
  })

  it('ComplexFixRuns table has ProjectStatusIndex GSI', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'PSP-ComplexFixRuns',
      GlobalSecondaryIndexes: Match.arrayWith([
        Match.objectLike({ IndexName: 'ProjectStatusIndex' }),
      ]),
    })
  })

  it('Config table exists with correct partition key', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'PSP-Config',
      KeySchema: [{ AttributeName: 'configId', KeyType: 'HASH' }],
    })
  })

  it('Projects table has PITR enabled', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'PSP-Projects',
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
    })
  })

  it('all tables have DeletionPolicy Retain', () => {
    const tables = template.findResources('AWS::DynamoDB::Table')
    for (const [, resource] of Object.entries(tables)) {
      expect(resource.DeletionPolicy).toBe('Retain')
    }
  })
})
