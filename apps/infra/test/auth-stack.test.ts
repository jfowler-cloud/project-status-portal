import * as cdk from 'aws-cdk-lib'
import { Template, Match } from 'aws-cdk-lib/assertions'
import { AuthStack } from '../lib/auth-stack'

describe('AuthStack', () => {
  let template: Template

  beforeAll(() => {
    const app = new cdk.App()
    const stack = new AuthStack(app, 'TestAuthStack')
    template = Template.fromStack(stack)
  })

  it('creates a Cognito UserPool', () => {
    template.resourceCountIs('AWS::Cognito::UserPool', 1)
  })

  it('UserPool has correct name and disables self-signup', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      UserPoolName: 'PSP-UserPool',
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
    })
  })

  it('UserPool uses email sign-in', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      UsernameAttributes: ['email'],
    })
  })

  it('UserPool has password policy', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      Policies: {
        PasswordPolicy: {
          MinimumLength: 8,
          RequireLowercase: true,
          RequireUppercase: true,
          RequireNumbers: true,
          RequireSymbols: false,
        },
      },
    })
  })

  it('creates a UserPool client without a secret', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      ClientName: 'PSP-WebClient',
      GenerateSecret: false,
    })
  })

  it('creates an Identity Pool that disallows unauthenticated access', () => {
    template.hasResourceProperties('AWS::Cognito::IdentityPool', {
      IdentityPoolName: 'PSP_IdentityPool',
      AllowUnauthenticatedIdentities: false,
    })
  })

  it('creates an admins user pool group', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolGroup', {
      GroupName: 'admins',
    })
  })

  it('creates two IAM roles for identity pool', () => {
    // Admin role + User role
    const roles = template.findResources('AWS::IAM::Role', {
      Properties: {
        AssumeRolePolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Principal: { Federated: 'cognito-identity.amazonaws.com' },
            }),
          ]),
        }),
      },
    })
    expect(Object.keys(roles).length).toBeGreaterThanOrEqual(2)
  })

  it('outputs UserPoolId, UserPoolClientId, and IdentityPoolId', () => {
    const outputs = template.findOutputs('*')
    const outputKeys = Object.keys(outputs)
    expect(outputKeys.some(k => k.startsWith('UserPoolId'))).toBe(true)
    expect(outputKeys.some(k => k.startsWith('UserPoolClientId'))).toBe(true)
    expect(outputKeys.some(k => k.startsWith('IdentityPoolId'))).toBe(true)
  })

  it('UserPool has DeletionPolicy Retain', () => {
    const userPools = template.findResources('AWS::Cognito::UserPool')
    for (const [, resource] of Object.entries(userPools)) {
      expect(resource.DeletionPolicy).toBe('Retain')
    }
  })
})
