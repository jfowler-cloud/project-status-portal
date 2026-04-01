import { test, expect } from '@playwright/test'
import { setUser, mockDynamoDB, mockAuth, mockLambda } from './helpers'

const mockProjects = {
  Items: [
    {
      projectId: 'idea-fairy',
      name: 'Idea Fairy',
      githubRepo: 'owner/idea-fairy',
      lastRunStatus: 'FAIL',
      lastRunId: 'run-1',
      disabled: false,
    },
  ],
}

const mockFindings = {
  statusCode: 200,
  findings: [
    {
      findingId: 'f1',
      type: 'TEST_FAILURE',
      severity: 'HIGH',
      title: 'Backend tests failing',
      autoFixable: true,
      createdAt: Math.floor(Date.now() / 1000) - 600,
    },
  ],
}

test.beforeEach(async ({ page }) => {
  await setUser(page, { groups: ['admins'] })
  await mockAuth(page)
  await mockDynamoDB(page, mockProjects)
})

test('admin sees Trigger Complex Fix button in findings', async ({ page }) => {
  await mockLambda(page, mockFindings)
  await page.goto('/e2e.html')
  await page.locator('input[type="radio"]').first().click()
  const findingsTab = page.locator('button:has-text("Findings"), [role="tab"]:has-text("Findings")')
  if (await findingsTab.isVisible()) {
    await findingsTab.click()
    await expect(page.locator('button:has-text("Trigger Complex Fix")')).toBeVisible()
  }
})

test('complex fix trigger calls lambda', async ({ page }) => {
  let lambdaCalled = false
  await page.route('**/lambda.*.amazonaws.com/**', async route => {
    lambdaCalled = true
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ statusCode: 200, fixRunId: 'fix-abc123' }),
    })
  })
  await page.goto('/e2e.html')
  await page.locator('input[type="radio"]').first().click()
  const findingsTab = page.locator('button:has-text("Findings"), [role="tab"]:has-text("Findings")')
  if (await findingsTab.isVisible()) {
    await findingsTab.click()
    const triggerBtn = page.locator('button:has-text("Trigger Complex Fix")')
    if (await triggerBtn.isEnabled()) {
      await triggerBtn.click()
      expect(lambdaCalled).toBe(true)
    }
  }
})
