import { test, expect } from '@playwright/test'
import { setUser, mockDynamoDB, mockAuth, mockLambda } from './helpers'

const mockProjects = {
  Items: [
    {
      projectId: 'idea-fairy',
      name: 'Idea Fairy',
      githubRepo: 'owner/idea-fairy',
      lastRunStatus: 'PASS',
      lastCoverage: 95.0,
      priority: 'high',
      disabled: false,
      lastRunAt: Math.floor(Date.now() / 1000) - 3600,
    },
    {
      projectId: 'helping-hands',
      name: 'Helping Hands',
      githubRepo: 'owner/helping-hands',
      lastRunStatus: 'FAIL',
      lastCoverage: 72.0,
      priority: 'medium',
      disabled: false,
    },
  ],
}

test.beforeEach(async ({ page }) => {
  await setUser(page)
  await mockAuth(page)
  await mockDynamoDB(page, mockProjects)
  await mockLambda(page, { statusCode: 200, findings: [] })
})

test('shows projects in dashboard', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('text=Idea Fairy')).toBeVisible()
  await expect(page.locator('text=Helping Hands')).toBeVisible()
})

test('shows project status badges', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('text=Pass').first()).toBeVisible()
  await expect(page.locator('text=Fail').first()).toBeVisible()
})

test('shows coverage values', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('text=95.0%')).toBeVisible()
  await expect(page.locator('text=72.0%')).toBeVisible()
})

test('shows Run All Tests button for admin', async ({ page }) => {
  await setUser(page, { groups: ['admins'] })
  await page.goto('/e2e.html')
  await expect(page.locator('button:has-text("Run All Tests")')).toBeVisible()
})

test('does not show Run All Tests for regular user', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('button:has-text("Run All Tests")')).not.toBeVisible()
})
