/**
 * E2E stub for aws-amplify/auth — returns fake credentials without Cognito.
 */
export async function fetchAuthSession() {
  const user = (window as any).__E2E_USER__ ?? { userId: 'e2e-user', email: 'e2e@test.com', groups: [] }
  return {
    credentials: {
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      sessionToken: 'mock-session-token',
      expiration: new Date(Date.now() + 3600000),
    },
    tokens: {
      idToken: {
        payload: {
          sub: user.userId,
          email: user.email,
          'cognito:groups': user.groups ?? [],
        },
      },
    },
  }
}
