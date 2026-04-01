import { Page } from '@playwright/test'

/** Inject a mock user before the app boots. */
export async function setUser(
  page: Page,
  opts: { userId?: string; email?: string; groups?: string[] } = {}
) {
  await page.addInitScript((user) => {
    (window as any).__E2E_USER__ = user
  }, {
    userId: opts.userId ?? 'e2e-user-1',
    email: opts.email ?? 'e2e@test.com',
    groups: opts.groups ?? [],
  })
}

/**
 * Marshal a plain JS value to DynamoDB wire format.
 * DynamoDBDocumentClient unmarshals these back to plain objects.
 */
function marshalValue(val: unknown): unknown {
  if (val === null || val === undefined) return { NULL: true }
  if (typeof val === 'boolean') return { BOOL: val }
  if (typeof val === 'number') return { N: String(val) }
  if (typeof val === 'string') return { S: val }
  if (Array.isArray(val)) return { L: val.map(marshalValue) }
  if (typeof val === 'object') {
    const m: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      m[k] = marshalValue(v)
    }
    return { M: m }
  }
  return { S: String(val) }
}

function marshalItem(item: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(item)) {
    out[k] = marshalValue(v)
  }
  return out
}

/** Stub all DynamoDB calls. Accepts plain JS objects — marshals to wire format automatically. */
export async function mockDynamoDB(page: Page, responseBody: { Items: Record<string, unknown>[] }) {
  const wireItems = responseBody.Items.map(marshalItem)
  await page.route(/dynamodb\..+\.amazonaws\.com/, async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/x-amz-json-1.0',
      body: JSON.stringify({ Items: wireItems, Count: wireItems.length, ScannedCount: wireItems.length }),
    })
  })
}

/** Stub all Lambda invocations. */
export async function mockLambda(page: Page, responseBody: object) {
  await page.route(/lambda\..+\.amazonaws\.com/, async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(responseBody),
    })
  })
}

/** Stub Cognito / auth calls. */
export async function mockAuth(page: Page) {
  await page.route(/cognito-idp\..+\.amazonaws\.com/, async route => {
    await route.fulfill({ status: 200, body: '{}' })
  })
  await page.route(/cognito-identity\..+\.amazonaws\.com/, async route => {
    await route.fulfill({
      status: 200,
      body: JSON.stringify({
        IdentityId: 'us-east-1:mock-identity',
        Credentials: {
          AccessKeyId: 'AKIAIOSFODNN7EXAMPLE',
          SecretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
          SessionToken: 'mock-session-token',
          Expiration: new Date(Date.now() + 3600000).toISOString(),
        },
      }),
    })
  })
}

/** Navigate to a view by clicking the nav link text. */
export async function navigateTo(page: Page, linkText: string) {
  await page.locator(`a:has-text("${linkText}")`).click()
}
