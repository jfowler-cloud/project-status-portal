import * as cdk from 'aws-cdk-lib'
import { Template } from 'aws-cdk-lib/assertions'
import { StorageStack } from '../lib/storage-stack'

describe('StorageStack', () => {
  let template: Template

  beforeAll(() => {
    const app = new cdk.App()
    const stack = new StorageStack(app, 'TestStorageStack')
    template = Template.fromStack(stack)
  })

  it('creates exactly 2 S3 buckets', () => {
    template.resourceCountIs('AWS::S3::Bucket', 2)
  })

  it('bucket blocks all public access', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    })
  })

  it('bucket has S3-managed encryption', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      BucketEncryption: {
        ServerSideEncryptionConfiguration: [{
          ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' },
        }],
      },
    })
  })

  it('bucket has a 30-day expiration lifecycle rule', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      LifecycleConfiguration: {
        Rules: [{
          ExpirationInDays: 30,
          Status: 'Enabled',
        }],
      },
    })
  })

  it('bucket has DeletionPolicy Retain', () => {
    const buckets = template.findResources('AWS::S3::Bucket')
    for (const [, resource] of Object.entries(buckets)) {
      expect(resource.DeletionPolicy).toBe('Retain')
    }
  })

  it('outputs ArtifactsBucketName', () => {
    const outputs = template.findOutputs('*')
    expect(Object.keys(outputs).some(k => k.startsWith('ArtifactsBucketName'))).toBe(true)
  })
})
