import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { setUser, mockAuth, mockDynamoDB, mockLambda } from './helpers'

test.describe('Accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await setUser(page)
    await mockAuth(page)
    await mockDynamoDB(page, { Items: [] })
    await mockLambda(page, { statusCode: 200, findings: [] })
  })

  test('Dashboard has no accessibility violations', async ({ page }) => {
    await page.goto('/e2e.html')
    await page.waitForSelector('a:has-text("Dashboard")')
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    expect(results.violations).toEqual([])
  })

  test('Run History has no accessibility violations', async ({ page }) => {
    await page.goto('/e2e.html')
    await page.getByRole('link', { name: 'Run History' }).click()
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    expect(results.violations).toEqual([])
  })

  test('Admin Projects has no accessibility violations', async ({ page }) => {
    await setUser(page, { groups: ['admins'] })
    await page.goto('/e2e.html')
    await page.getByRole('link', { name: 'Admin' }).click()
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    expect(results.violations).toEqual([])
  })
})
