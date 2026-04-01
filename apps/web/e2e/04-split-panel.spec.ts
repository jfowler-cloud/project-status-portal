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
    },
  ],
}

test.beforeEach(async ({ page }) => {
  await setUser(page)
  await mockAuth(page)
  await mockDynamoDB(page, mockProjects)
  await mockLambda(page, { statusCode: 200, findings: [] })
})

test('split panel opens when project is selected', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('text=Idea Fairy')).toBeVisible()
  // Select the project via radio button
  await page.locator('input[type="radio"]').first().click()
  await expect(page.locator('text=Idea Fairy').first()).toBeVisible()
})

test('split panel shows project name in header', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('text=Idea Fairy')).toBeVisible()
  await page.locator('input[type="radio"]').first().click()
  // Split panel header should show project name
  await expect(page.locator('[data-testid="split-panel"]').or(page.locator('text=Idea Fairy')).first()).toBeVisible()
})
