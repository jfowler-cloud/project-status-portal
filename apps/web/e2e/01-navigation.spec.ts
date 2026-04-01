import { test, expect } from '@playwright/test'
import { setUser, mockDynamoDB, mockAuth, mockLambda } from './helpers'

test.beforeEach(async ({ page }) => {
  await setUser(page)
  await mockAuth(page)
  await mockDynamoDB(page, { Items: [] })
  await mockLambda(page, { statusCode: 200, findings: [] })
})

test('loads the app and shows dashboard', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('a:has-text("Dashboard")')).toBeVisible()
})

test('shows Dashboard nav link', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('a:has-text("Dashboard")')).toBeVisible()
})

test('shows Run History nav link', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('a:has-text("Run History")')).toBeVisible()
})

test('does not show Admin link for regular user', async ({ page }) => {
  await page.goto('/e2e.html')
  await expect(page.locator('a:has-text("Admin")')).not.toBeVisible()
})

test('shows Admin link for admin user', async ({ page }) => {
  await setUser(page, { groups: ['admins'] })
  await page.goto('/e2e.html')
  await expect(page.locator('a:has-text("Admin")')).toBeVisible()
})

test('navigates to Run History', async ({ page }) => {
  await page.goto('/e2e.html')
  await page.locator('a:has-text("Run History")').click()
  await expect(page.locator('text=No runs yet')).toBeVisible()
})
