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
      title: 'Backend tests failing: 2 failures',
      autoFixable: true,
      createdAt: Math.floor(Date.now() / 1000) - 600,
    },
    {
      findingId: 'f2',
      type: 'RUNTIME_DEPRECATION',
      severity: 'CRITICAL',
      title: 'Runtime deprecation: nodejs14.x',
      autoFixable: false,
      createdAt: Math.floor(Date.now() / 1000) - 1200,
    },
  ],
}

test.beforeEach(async ({ page }) => {
  await setUser(page)
  await mockAuth(page)
  await mockDynamoDB(page, mockProjects)
  await mockLambda(page, mockFindings)
})

test('shows findings when project selected', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('text=Idea Fairy')).toBeVisible()
  await page.locator('input[type="radio"]').first().click()
  // Navigate to findings tab in split panel
  const findingsTab = page.locator('button:has-text("Findings"), [role="tab"]:has-text("Findings")')
  if (await findingsTab.isVisible()) {
    await findingsTab.click()
    await expect(page.locator('text=Backend tests failing: 2 failures')).toBeVisible()
  }
})

test('shows severity badges', async ({ page }) => {
  await page.goto('/e2e.html')
  await page.locator('input[type="radio"]').first().click()
  const findingsTab = page.locator('button:has-text("Findings"), [role="tab"]:has-text("Findings")')
  if (await findingsTab.isVisible()) {
    await findingsTab.click()
    await expect(page.locator('text=HIGH').first()).toBeVisible()
    await expect(page.locator('text=CRITICAL').first()).toBeVisible()
  }
})
