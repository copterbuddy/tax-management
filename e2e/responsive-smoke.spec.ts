import { expect, test } from '@playwright/test';
import { seedAppStorage } from './fixtures';

test.describe('Responsive desktop & mobile smoke journeys', () => {
  test.beforeEach(async ({ page }) => {
    await seedAppStorage(page, 'th');
  });

  test('switches cleanly between desktop table and mobile cards on Trades & Dividends tabs', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    await page.goto('/');

    if (isMobile) {
      await expect(page.locator('.trade-cards')).toBeVisible();
      await expect(page.locator('.trade-table')).toBeHidden();
    } else {
      await expect(page.locator('.trade-table')).toBeVisible();
      await expect(page.locator('.trade-cards')).toBeHidden();
    }

    // Switch to Dividends tab
    await page.locator('.tab-btn').nth(1).click();

    if (isMobile) {
      await expect(page.locator('.trade-cards')).toBeVisible();
      await expect(page.locator('.trade-table')).toBeHidden();
    } else {
      await expect(page.locator('.trade-table')).toBeVisible();
      await expect(page.locator('.trade-cards')).toBeHidden();
    }
  });

  test('displays visible dividend remittance history & doc-ref dialog on both desktop and mobile', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    await page.goto('/#dividends');

    if (isMobile) {
      const aaplCard = page.locator('.trade-cards .trade-card', { hasText: 'AAPL' });
      await expect(aaplCard).toBeVisible();

      const historyBtn = aaplCard.getByRole('button', { name: /ประวัติการนำเข้า/ });
      await expect(historyBtn).toBeVisible();
      await historyBtn.click();

      const history = aaplCard.locator('.mobile-remittance-history');
      await expect(history).toBeVisible();
      await expect(history).toContainText('2026-03-15');
      await expect(history).toContainText('$102.00');
      await expect(history).toContainText('฿3,508.80');
      await expect(history).toContainText('฿619.20');

      // Open doc-ref dialog from mobile history
      await history.locator('.doc-link').click();
      await expect(page.getByRole('dialog')).toBeVisible();
    } else {
      const aaplRow = page.locator('.trade-table tbody tr.trade-row', { hasText: 'AAPL' });
      await expect(aaplRow).toBeVisible();
      await aaplRow.click();

      const historyRow = page.locator('.remittance-history-row');
      await expect(historyRow).toBeVisible();
      await expect(historyRow).toContainText('2026-03-15');
      await expect(historyRow).toContainText('$102.00');
      await expect(historyRow).toContainText('฿3,508.80');
      await expect(historyRow).toContainText('฿619.20');

      await historyRow.locator('.doc-link').click();
      await expect(page.getByRole('dialog')).toBeVisible();
    }
  });

  test('does not expand unremitted dividends and deletes with a single confirmation dialog', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    await page.goto('/#dividends');

    if (isMobile) {
      const nvdaCard = page.locator('.trade-cards .trade-card', { hasText: 'NVDA' });
      await expect(nvdaCard).toBeVisible();
      await expect(nvdaCard.getByRole('button', { name: /ประวัติการนำเข้า/ })).toHaveCount(0);

      await nvdaCard.locator('.btn-delete').click();
    } else {
      const nvdaRow = page.locator('.trade-table tbody tr.trade-row', { hasText: 'NVDA' });
      await expect(nvdaRow).toBeVisible();
      await nvdaRow.click();
      await expect(page.locator('.remittance-history-row')).toHaveCount(0);

      await nvdaRow.locator('.btn-delete').click();
    }

    const confirmOverlay = page.locator('.trade-form-overlay');
    await expect(confirmOverlay).toHaveCount(1);
    await expect(confirmOverlay).toBeVisible();

    await confirmOverlay.locator('.btn-danger').click();

    // No second confirmation dialog should appear, and NVDA should be removed
    await expect(page.locator('.trade-form-overlay')).toHaveCount(0);
    if (isMobile) {
      await expect(page.locator('.trade-cards .trade-card', { hasText: 'NVDA' })).toHaveCount(0);
    } else {
      await expect(page.locator('.trade-table tbody tr.trade-row', { hasText: 'NVDA' })).toHaveCount(0);
    }
  });

  test('expands trade fee breakdown and notes on desktop rows and mobile cards', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    await page.goto('/');

    if (isMobile) {
      const sellCard = page.locator('.trade-cards .trade-card.card-sell');
      await expect(sellCard).toBeVisible();
      await sellCard.getByRole('button', { name: /รายละเอียด/ }).click();

      const detail = sellCard.locator('.mobile-trade-detail');
      await expect(detail).toBeVisible();
      await expect(detail).toContainText('$2.10');
      await expect(detail).toContainText('-$0.20');
      await expect(detail).toContainText('Partial profit take');
    } else {
      const sellRow = page.locator('.trade-table tbody tr.row-sell');
      await expect(sellRow).toBeVisible();
      await sellRow.click();

      const detail = page.locator('.trade-detail-row');
      await expect(detail).toBeVisible();
      await expect(detail).toContainText('$2.10');
      await expect(detail).toContainText('-$0.20');
      await expect(detail).toContainText('Partial profit take');
    }
  });

  test('renders Remittance Log tab and responsive header controls / mobile menu sheet', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    await page.goto('/#remittances');

    const remitTable = page.locator('.remit-log-table');
    await expect(remitTable).toBeVisible();
    await expect(remitTable).toContainText('2026-03-01');
    await expect(remitTable).toContainText('Wire to SCB');

    if (isMobile) {
      await expect(page.locator('.header-secondary-controls')).toBeHidden();
      const menuBtn = page.locator('.header-menu-btn');
      await expect(menuBtn).toBeVisible();
      await menuBtn.click();
      await expect(page.locator('.mobile-header-sheet')).toBeVisible();
    } else {
      await expect(page.locator('.header-secondary-controls')).toBeVisible();
      await expect(page.locator('.header-menu-btn')).toBeHidden();
    }
  });
});
