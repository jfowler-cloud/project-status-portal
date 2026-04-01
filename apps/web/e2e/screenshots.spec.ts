/**
 * Screenshot capture spec — generates docs/images/ for the README.
 * Run with: npx playwright test e2e/screenshots.spec.ts
 */
import { test, Page } from '@playwright/test'
import { setUser, mockAuth, mockLambda } from './helpers'

const OUT = '/home/user/Desktop/Projects/project-status-portal/docs/images'

// Marshal a plain JS value to DynamoDB wire format
function mv(val: unknown): unknown {
  if (val === null || val === undefined) return { NULL: true }
  if (typeof val === 'boolean') return { BOOL: val }
  if (typeof val === 'number') return { N: String(val) }
  if (typeof val === 'string') return { S: val }
  if (Array.isArray(val)) return { L: (val as unknown[]).map(mv) }
  if (typeof val === 'object') {
    const m: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) m[k] = mv(v)
    return { M: m }
  }
  return { S: String(val) }
}
function marshalItems(items: Record<string, unknown>[]) {
  return items.map(item => {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(item)) out[k] = mv(v)
    return out
  })
}

const now = Math.floor(Date.now() / 1000)

const projects = [
  { projectId: 'idea-fairy', name: 'Idea Fairy', githubRepo: 'owner/idea-fairy', lastRunStatus: 'PASS', lastCoverage: 97.4, priority: 'high', disabled: false, lastRunAt: now - 1800 },
  { projectId: 'helping-hands', name: 'Helping Hands', githubRepo: 'owner/helping-hands', lastRunStatus: 'FAIL', lastCoverage: 71.2, priority: 'medium', disabled: false, lastRunAt: now - 7200 },
  { projectId: 'career-path', name: 'Career Path Architect', githubRepo: 'owner/career-path', lastRunStatus: 'PASS', lastCoverage: 94.1, priority: 'medium', disabled: false, lastRunAt: now - 3600 },
  { projectId: 'forensics-ai', name: 'Forensics AI', githubRepo: 'owner/forensics-ai', lastRunStatus: 'WARN', lastCoverage: 83.5, priority: 'low', disabled: false, lastRunAt: now - 10800 },
  { projectId: 'psp', name: 'Project Status Portal', githubRepo: 'owner/project-status-portal', lastRunStatus: 'PASS', lastCoverage: 99.1, priority: 'high', disabled: false, lastRunAt: now - 900 },
]

const runs = [
  { runId: 'run-abc123def456', status: 'PASS', avgCoverage: 89.1, summary: { passed: 5, failed: 0, total: 5 }, triggeredBy: 'schedule', createdAt: now - 900 },
  { runId: 'run-xyz789abc012', status: 'FAIL', avgCoverage: 76.3, summary: { passed: 4, failed: 1, total: 5 }, triggeredBy: 'manual', createdAt: now - 7200 },
  { runId: 'run-def456ghi789', status: 'PASS', avgCoverage: 91.0, summary: { passed: 5, failed: 0, total: 5 }, triggeredBy: 'schedule', createdAt: now - 86400 },
  { runId: 'run-ghi012jkl345', status: 'PASS', avgCoverage: 88.7, summary: { passed: 5, failed: 0, total: 5 }, triggeredBy: 'schedule', createdAt: now - 172800 },
]

const findings = {
  statusCode: 200,
  findings: [
    { findingId: 'f1', type: 'TEST_FAILURE', severity: 'HIGH', title: 'Backend tests failing: 3 failures in test_api.py', autoFixable: true, createdAt: now - 7200 },
    { findingId: 'f2', type: 'RUNTIME_DEPRECATION', severity: 'CRITICAL', title: 'Lambda runtime nodejs16.x reaches EOL in 22 days', autoFixable: false, createdAt: now - 3600 },
    { findingId: 'f3', type: 'COVERAGE_DROP', severity: 'MEDIUM', title: 'Frontend coverage dropped from 84.1% to 71.2%', autoFixable: false, createdAt: now - 7200 },
  ],
}

async function setupDynamoDB(page: Page, items: Record<string, unknown>[]) {
  const wire = marshalItems(items)
  await page.route(/dynamodb\..+\.amazonaws\.com/, async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/x-amz-json-1.0',
      body: JSON.stringify({ Items: wire, Count: wire.length, ScannedCount: wire.length }),
    })
  })
}

async function waitForTable(page: Page) {
  // Wait for loading spinner to disappear
  await page.waitForFunction(() => !document.body.innerText.includes('Loading'), { timeout: 8000 })
  await page.waitForTimeout(400)
}

test.use({ viewport: { width: 1600, height: 900 } })

test('01 - dashboard (regular user)', async ({ page }) => {
  await setUser(page)
  await mockAuth(page)
  await setupDynamoDB(page, projects)
  await mockLambda(page, { statusCode: 200, findings: [] })
  await page.goto('/e2e.html')
  await waitForTable(page)
  await page.screenshot({ path: `${OUT}/01_dashboard.png`, fullPage: false })
})

test('02 - dashboard with split panel open', async ({ page }) => {
  await setUser(page, { groups: ['admins'] })
  await mockAuth(page)
  await setupDynamoDB(page, projects)
  await mockLambda(page, findings)
  await page.goto('/e2e.html?nav-closed')
  await waitForTable(page)
  // Select the Helping Hands row (FAIL status)
  await page.locator('input[type="radio"]').nth(1).click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/02_split_panel.png`, fullPage: false })
})

test('03 - run history', async ({ page }) => {
  await setUser(page)
  await mockAuth(page)
  await setupDynamoDB(page, runs)
  await mockLambda(page, { statusCode: 200, findings: [] })
  await page.goto('/e2e.html?nav-closed#runs')
  await waitForTable(page)
  await page.screenshot({ path: `${OUT}/03_run_history.png`, fullPage: false })
})

test('04 - admin projects view', async ({ page }) => {
  await setUser(page, { groups: ['admins'] })
  await mockAuth(page)
  await setupDynamoDB(page, projects)
  await mockLambda(page, { statusCode: 200, findings: [] })
  await page.goto('/e2e.html?nav-closed#admin')
  await waitForTable(page)
  await page.screenshot({ path: `${OUT}/04_admin_projects.png`, fullPage: false })
})
