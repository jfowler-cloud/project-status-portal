import * as cdk from 'aws-cdk-lib'
import * as codecommit from 'aws-cdk-lib/aws-codecommit'
import * as ecr from 'aws-cdk-lib/aws-ecr'
import * as iam from 'aws-cdk-lib/aws-iam'
import { Construct } from 'constructs'

interface CodeCommitStackProps extends cdk.StackProps {
  /** AWS account ID of the test/dev account that needs cross-account access */
  testDevAccountId: string
  /** List of CodeCommit repository names to create */
  repositoryNames: string[]
}

export class CodeCommitStack extends cdk.Stack {
  public readonly repositories: Map<string, codecommit.Repository> = new Map()
  public readonly crossAccountRole: iam.Role
  public readonly buildImageRepo: ecr.Repository

  constructor(scope: Construct, id: string, props: CodeCommitStackProps) {
    super(scope, id, props)

    const { testDevAccountId, repositoryNames } = props

    // Create CodeCommit repositories
    for (const repoName of repositoryNames) {
      const repo = new codecommit.Repository(this, `Repo-${repoName}`, {
        repositoryName: repoName,
        description: `CodeCommit mirror for ${repoName}`,
      })
      this.repositories.set(repoName, repo)

      new cdk.CfnOutput(this, `${repoName}-CloneUrl`, {
        value: repo.repositoryCloneUrlHttp,
        description: `HTTPS clone URL for ${repoName}`,
      })

      new cdk.CfnOutput(this, `${repoName}-GrcUrl`, {
        value: `codecommit::${this.region}://${repoName}`,
        description: `GRC clone URL for ${repoName}`,
      })
    }

    // ── Shared build image ECR repo ──────────────────────────────────────────
    // Pre-built image with Node 22, Python 3.12, uv, pnpm, aws-cdk, Playwright
    // Eliminates ~2-3 min of install time per CodeBuild job
    this.buildImageRepo = new ecr.Repository(this, 'BuildImageRepo', {
      repositoryName: 'psp-build-image',
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      lifecycleRules: [{ maxImageCount: 5, description: 'Keep last 5 images' }],
    })

    // Allow dev account to pull the image
    this.buildImageRepo.grantPull(new iam.AccountPrincipal(testDevAccountId))

    new cdk.CfnOutput(this, 'BuildImageRepoUri', {
      value: this.buildImageRepo.repositoryUri,
      description: 'ECR URI for the shared portfolio build image',
    })

    // Cross-account role for test/dev account CodeBuild to clone and create PRs
    this.crossAccountRole = new iam.Role(this, 'CrossAccountCodeCommitRole', {
      roleName: 'PSP-CrossAccountCodeCommit',
      assumedBy: new iam.AccountPrincipal(testDevAccountId),
      description: 'Allows test/dev account to clone repos and create PRs in prod CodeCommit',
      maxSessionDuration: cdk.Duration.hours(1),
    })

    const repoArns = repositoryNames.map(
      name => `arn:aws:codecommit:${this.region}:${this.account}:${name}`
    )

    // Read access (clone)
    this.crossAccountRole.addToPolicy(new iam.PolicyStatement({
      sid: 'CodeCommitReadAccess',
      actions: [
        'codecommit:GitPull',
        'codecommit:GetRepository',
        'codecommit:GetBranch',
        'codecommit:GetCommit',
        'codecommit:ListBranches',
      ],
      resources: repoArns,
    }))

    // PR creation access (fix agent pushes branches and creates PRs targeting dev)
    this.crossAccountRole.addToPolicy(new iam.PolicyStatement({
      sid: 'CodeCommitPRAccess',
      actions: [
        'codecommit:GitPush',
        'codecommit:CreatePullRequest',
        'codecommit:CreateBranch',
        'codecommit:GetPullRequest',
        'codecommit:UpdatePullRequestDescription',
      ],
      resources: repoArns,
    }))

    new cdk.CfnOutput(this, 'CrossAccountRoleArn', {
      value: this.crossAccountRole.roleArn,
      description: 'Role ARN for test/dev account to assume',
    })
  }
}
