/// <reference types="vite/client" />

function requireEnv(name: string, fallback: string): string {
  const value = import.meta.env[name]
  if (value) return value
  // Allow fallbacks in test/dev; fail in production builds
  if (import.meta.env.MODE === 'production') {
    throw new Error(`Missing required environment variable: ${name}. Run ./scripts/setup-env.sh to populate.`)
  }
  return fallback
}

export const amplifyConfig = {
  Auth: {
    Cognito: {
      userPoolId: requireEnv('VITE_USER_POOL_ID', 'us-east-1_PLACEHOLDER'),
      userPoolClientId: requireEnv('VITE_USER_POOL_CLIENT_ID', 'PLACEHOLDER'),
      identityPoolId: requireEnv('VITE_IDENTITY_POOL_ID', 'us-east-1:00000000-0000-0000-0000-000000000000'),
      loginWith: { email: true },
      signUpVerificationMethod: 'code' as const,
      userAttributes: { email: { required: true } },
      allowGuestAccess: false,
      passwordFormat: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireNumbers: true,
        requireSpecialCharacters: false,
      },
    },
  },
}

export const awsConfig = {
  region: import.meta.env.VITE_AWS_REGION || 'us-east-1',
  tables: {
    projects: import.meta.env.VITE_PSP_PROJECTS_TABLE || 'PSP-Projects',
    testRuns: import.meta.env.VITE_PSP_TEST_RUNS_TABLE || 'PSP-TestRuns',
    projectRuns: import.meta.env.VITE_PSP_PROJECT_RUNS_TABLE || 'PSP-ProjectRuns',
    findings: import.meta.env.VITE_PSP_FINDINGS_TABLE || 'PSP-Findings',
    complexFixRuns: import.meta.env.VITE_PSP_COMPLEX_FIX_RUNS_TABLE || 'PSP-ComplexFixRuns',
  },
  functions: {
    triggerRun: import.meta.env.VITE_TRIGGER_RUN_FN || 'PSP-TriggerRun',
    triggerComplexFix: import.meta.env.VITE_TRIGGER_COMPLEX_FIX_FN || 'PSP-TriggerComplexFix',
    listFindings: import.meta.env.VITE_LIST_FINDINGS_FN || 'PSP-ListFindings',
    getRunStatus: import.meta.env.VITE_GET_RUN_STATUS_FN || 'PSP-GetRunStatus',
    getConfig: import.meta.env.VITE_GET_CONFIG_FN || 'PSP-GetConfig',
    updateConfig: import.meta.env.VITE_UPDATE_CONFIG_FN || 'PSP-UpdateConfig',
    manageProject: import.meta.env.VITE_MANAGE_PROJECT_FN || 'PSP-ManageProject',
    deployPipelines: import.meta.env.VITE_DEPLOY_PIPELINES_FN || 'PSP-DeployPipelines',
  },
}
