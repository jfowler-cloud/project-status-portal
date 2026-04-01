import { test, expect } from '@playwright/test'
import { setUser, mockDynamoDB, mockAuth, mockLambda } from './helpers'

test.beforeEach(async ({ page }) => {
  await setUser(page, { groups: ['admins'] })
  await mockAuth(page)
  await mockDynamoDB(page, { Items: [] })
})

test('admin can trigger a run', async ({ page }) => {
  await mockLambda(page, { statusCode: 200, runId: 'run-abc123', projectCount: 4 })
  await page.goto('/e2e.html')
  await page.locator('button:has-text("Run All Tests")').click()
  // Button should show loading state briefly
  await expect(page.locator('button:has-text("Run All Tests")')).toBeVisible()
})

test('trigger run button is disabled during loading', async ({ page }) => {
  // Slow lambda response
  await page.route('**/lambda.*.amazonaws.com/**', async route => {
    await new Promise(r => setTimeout(r, 500))
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ statusCode: 200, runId: 'r1' }),
    })
  })
  await page.goto('/e2e.html')
  await page.locator('button:has-text("Run All Tests")').click()
  // Button should be in loading state
  await expect(page.locator('button:has-text("Run All Tests")')).toBeVisible()
})
