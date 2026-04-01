import { test, expect } from '@playwright/test'
import { setUser, mockDynamoDB, mockAuth, mockLambda } from './helpers'

const mockProjects = {
  Items: [
    {
      projectId: 'idea-fairy',
      name: 'Idea Fairy',
      githubRepo: 'owner/idea-fairy',
      branch: 'main',
      priority: 'high',
      lastCoverage: 95.0,
      disabled: false,
      consecutiveSetupFailures: 0,
      lastRunAt: Math.floor(Date.now() / 1000) - 3600,
    },
  ],
}

test.beforeEach(async ({ page }) => {
  await setUser(page, { groups: ['admins'] })
  await mockAuth(page)
  await mockDynamoDB(page, mockProjects)
  await mockLambda(page, { statusCode: 200, findings: [] })
})

test('admin can navigate to Admin view', async ({ page }) => {
  await page.goto('/e2e.html')
  await page.locator('a:has-text("Admin")').click()
  await expect(page.locator('text=Admin: Projects')).toBeVisible()
})

test('admin view shows project details', async ({ page }) => {
  await page.goto('/e2e.html')
  await page.locator('a:has-text("Admin")').click()
  await expect(page.locator('text=Idea Fairy')).toBeVisible()
  await expect(page.locator('text=owner/idea-fairy')).toBeVisible()
})

test('admin view shows project status', async ({ page }) => {
  await page.goto('/e2e.html')
  await page.locator('a:has-text("Admin")').click()
  await expect(page.locator('text=Active').first()).toBeVisible()
})

test('non-admin cannot see Admin link', async ({ page }) => {
  await setUser(page, { groups: [] })
  await page.goto('/e2e.html')
  await expect(page.locator('a:has-text("Admin")')).not.toBeVisible()
})
