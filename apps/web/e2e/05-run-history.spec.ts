import { test, expect } from '@playwright/test'
import { setUser, mockDynamoDB, mockAuth, mockLambda } from './helpers'

const mockRuns = {
  Items: [
    {
      runId: 'run-abc123def456',
      status: 'PASS',
      avgCoverage: 88.5,
      summary: { passed: 4, failed: 0, total: 4 },
      triggeredBy: 'schedule',
      createdAt: Math.floor(Date.now() / 1000) - 3600,
    },
    {
      runId: 'run-xyz789',
      status: 'FAIL',
      avgCoverage: 75.0,
      summary: { passed: 3, failed: 1, total: 4 },
      triggeredBy: 'manual',
      createdAt: Math.floor(Date.now() / 1000) - 7200,
    },
  ],
}

test.beforeEach(async ({ page }) => {
  await setUser(page)
  await mockAuth(page)
  await mockDynamoDB(page, mockRuns)
  await mockLambda(page, { statusCode: 200, findings: [] })
})

test('shows run history', async ({ page }) => {
  await page.goto('/e2e.html')
  await page.locator('a:has-text("Run History")').click()
  await expect(page.locator('text=run-abc1...')).toBeVisible()
})

test('shows run statuses', async ({ page }) => {
  await page.goto('/e2e.html')
  await page.locator('a:has-text("Run History")').click()
  await expect(page.locator('text=Pass').first()).toBeVisible()
  await expect(page.locator('text=Fail').first()).toBeVisible()
})

test('shows triggered by column', async ({ page }) => {
  await page.goto('/e2e.html')
  await page.locator('a:has-text("Run History")').click()
  await expect(page.locator('text=schedule')).toBeVisible()
  await expect(page.locator('text=manual')).toBeVisible()
})

test('can select a run', async ({ page }) => {
  await page.goto('/e2e.html')
  await page.locator('a:has-text("Run History")').click()
  await expect(page.locator('text=run-abc1...')).toBeVisible()
  await page.locator('input[type="radio"]').first().click()
})
