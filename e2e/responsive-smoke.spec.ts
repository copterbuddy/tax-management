import { expect, test, type Page } from '@playwright/test';
import { seedAppStorage } from './fixtures';

async function assertNoHorizontalOverflow(page: Page) {
  const { docScroll, bodyScroll, innerWidth } = await page.evaluate(() => ({
    docScroll: document.documentElement.scrollWidth,
    bodyScroll: document.body.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(docScroll).toBeLessThanOrEqual(innerWidth);
  expect(bodyScroll).toBeLessThanOrEqual(innerWidth);
}

test.describe('Responsive 3-tier E2E journeys (desktop 1280, tablet 768, mobile 390)', () => {
  test.beforeEach(async ({ page }) => {
    await seedAppStorage(page, 'th');
  });

  test('renders unified HeaderMenu, global tax-year sync, collapsed Outstanding Proceeds, and zero horizontal overflow across all 3 tabs', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    const isTablet = testInfo.project.name === 'tablet';

    await page.goto('/');

    // Global tax year lives in header & per-tab year filter is removed
    const yearSelect = page.locator('#global-tax-year');
    await expect(yearSelect).toBeVisible();
    await expect(yearSelect).toHaveValue('2026');
    await expect(page.locator('.year-filter')).toHaveCount(0);

    // Outstanding Proceeds starts collapsed on Trades tab and expands cleanly
    const outstanding = page.locator('details.outstanding-proceeds');
    await expect(outstanding).toBeVisible();
    await expect(outstanding).not.toHaveAttribute('open', '');
    await outstanding.locator('summary').click();
    await expect(outstanding).toHaveAttribute('open', '');

    // Responsive Trades view + zero overflow
    if (isMobile) {
      await expect(page.locator('.trade-cards')).toBeVisible();
      await expect(page.locator('.trade-table')).toBeHidden();
    } else {
      await expect(page.locator('.trade-table')).toBeVisible();
      await expect(page.locator('.trade-cards')).toBeHidden();
    }
    await assertNoHorizontalOverflow(page);

    // Switch to Dividends tab: 4 KPI cards, responsive .col-tablet-hide, zero overflow
    await page.locator('.tab-btn').nth(1).click();
    await expect(page.locator('.kpi-grid .kpi-card')).toHaveCount(4);
    await expect(page.locator('#global-tax-year')).toHaveValue('2026');
    if (isMobile) {
      await expect(page.locator('.trade-cards')).toBeVisible();
      await expect(page.locator('.trade-table')).toBeHidden();
    } else {
      await expect(page.locator('.trade-table')).toBeVisible();
      await expect(page.locator('.trade-cards')).toBeHidden();
      if (isTablet) {
        await expect(page.locator('.trade-table thead th.col-tablet-hide')).toBeHidden();
      } else {
        await expect(page.locator('.trade-table thead th.col-tablet-hide')).toBeVisible();
      }
    }
    await assertNoHorizontalOverflow(page);

    // Switch to Remittances tab: desktop/tablet table vs mobile cards + summary banner, zero overflow
    await page.locator('.tab-btn').nth(2).click();
    await expect(page.locator('#global-tax-year')).toHaveValue('2026');
    if (isMobile) {
      await expect(page.locator('.trade-cards')).toBeVisible();
      await expect(page.locator('.remit-cards-summary')).toBeVisible();
      await expect(page.locator('.remit-cards-summary')).toContainText('$500.00');
      await expect(page.locator('.remit-log-table')).toBeHidden();
    } else {
      const remitTable = page.locator('.remit-log-table');
      await expect(remitTable).toBeVisible();
      await expect(remitTable).toContainText('2026-03-01');
      await expect(remitTable).toContainText('Wire to SCB');
      await expect(page.locator('.trade-cards')).toBeHidden();
    }
    await assertNoHorizontalOverflow(page);

    // Unified HeaderMenu works on all viewports
    const menuBtn = page.locator('.header-menu-btn');
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    const menuPanel = page.locator('.header-menu-panel');
    await expect(menuPanel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menuPanel).toBeHidden();
  });

  test('displays visible dividend remittance history & doc-ref dialog on desktop, tablet, and mobile', async ({
    page,
  }, testInfo) => {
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

      await history.locator('.doc-link').click();
      await expect(page.getByRole('dialog')).toBeVisible();
    } else {
      const aaplRow = page.locator('.trade-table tbody tr.trade-row', { hasText: 'AAPL' });
      await expect(aaplRow).toBeVisible();
      await aaplRow.locator('.row-expand-btn').click();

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

  test('keeps remitted delete disabled and deletes unremitted dividends via BaseDialog confirm', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    await page.goto('/#dividends');

    if (isMobile) {
      const aaplCard = page.locator('.trade-cards .trade-card', { hasText: 'AAPL' });
      await expect(aaplCard.locator('.btn-delete')).toBeDisabled();

      const nvdaCard = page.locator('.trade-cards .trade-card', { hasText: 'NVDA' });
      await expect(nvdaCard).toBeVisible();
      await expect(nvdaCard.getByRole('button', { name: /ประวัติการนำเข้า/ })).toHaveCount(0);

      await nvdaCard.locator('.btn-delete').click();
    } else {
      const aaplRow = page.locator('.trade-table tbody tr.trade-row', { hasText: 'AAPL' });
      await expect(aaplRow.locator('.btn-delete')).toBeDisabled();

      const nvdaRow = page.locator('.trade-table tbody tr.trade-row', { hasText: 'NVDA' });
      await expect(nvdaRow).toBeVisible();
      await nvdaRow.click();
      await expect(page.locator('.remittance-history-row')).toHaveCount(0);

      await nvdaRow.locator('.btn-delete').click();
    }

    const confirmDialog = page.getByRole('alertdialog');
    await expect(confirmDialog).toHaveCount(1);
    await expect(confirmDialog).toBeVisible();

    await confirmDialog.locator('.btn-danger').click();

    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    if (isMobile) {
      await expect(page.locator('.trade-cards .trade-card', { hasText: 'NVDA' })).toHaveCount(0);
    } else {
      await expect(
        page.locator('.trade-table tbody tr.trade-row', { hasText: 'NVDA' }),
      ).toHaveCount(0);
    }
  });

  test('expands trade fee breakdown and notes on desktop/tablet rows and mobile cards', async ({
    page,
  }, testInfo) => {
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
      await sellRow.locator('.row-expand-btn').click();

      const detail = page.locator('.trade-detail-row');
      await expect(detail).toBeVisible();
      await expect(detail).toContainText('$2.10');
      await expect(detail).toContainText('-$0.20');
      await expect(detail).toContainText('Partial profit take');
    }
  });
});

test.describe('English locale & dark theme switch smoke', () => {
  test('renders English labels and toggles dark theme cleanly without horizontal overflow', async ({
    page,
  }) => {
    await seedAppStorage(page, 'en');
    await page.goto('/');

    await expect(page.getByRole('tab', { name: /Trade Log/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Dividends/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Remittance Log/ })).toBeVisible();

    await page.locator('.header-menu-btn').click();
    const menuPanel = page.locator('.header-menu-panel');
    await menuPanel.getByRole('button', { name: /Dark/i }).click();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.keyboard.press('Escape');
    await assertNoHorizontalOverflow(page);
  });
});

test.describe('Sell-to-remittance tax visualization flows', () => {
  test.beforeEach(async ({ page }) => {
    await seedAppStorage(page, 'th');
  });

  test('supports collapsed ProceedsJourneyCard + FX simulator, TaxSplitBar + 4-step trace, and MonthlyRemittanceChart month filter without horizontal overflow', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';

    // 1. Trades tab: collapsed ProceedsJourneyCard + FX simulator
    await page.goto('/');
    const journey = page.locator('details.proceeds-journey');
    await expect(journey).toBeVisible();
    await expect(journey).not.toHaveAttribute('open', '');
    await journey.locator('summary').click();
    await expect(journey).toHaveAttribute('open', '');

    await journey.locator('.journey-fx-input').fill('35');
    await expect(journey.locator('.journey-sim-result')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 2. Remittances tab: TaxSplitBar + 4-step FIFO trace
    await page.locator('.tab-btn').nth(2).click();
    const scope = isMobile ? page.locator('.trade-cards') : page.locator('.remit-log-table');
    await expect(scope.locator('.tax-split').first()).toBeVisible();
    await scope.locator('.remit-trace-toggle').first().click();
    await expect(scope.locator('.remit-trace-pane').first()).toBeVisible();
    await expect(scope.locator('.remit-trace-pane').first()).toContainText('2026-01-10');
    await assertNoHorizontalOverflow(page);

    // 3. Collapsed MonthlyRemittanceChart + month click filter
    const chart = page.locator('details.monthly-remit-chart');
    await expect(chart).toBeVisible();
    await expect(chart).not.toHaveAttribute('open', '');
    await chart.locator('summary').click();
    await expect(chart).toHaveAttribute('open', '');
    await expect(chart.locator('.monthly-chart-svg')).toBeVisible();

    await chart.locator('.monthly-chart-month-btn[data-month="3"]').click();
    await expect(chart.locator('.monthly-chart-inspector')).toBeVisible();
    await expect(scope).toContainText('2026-03-01');
    await expect(scope).not.toContainText('2026-05-10');

    await page.locator('.month-filter-bar button').click();
    await expect(scope).toContainText('2026-05-10');
    await assertNoHorizontalOverflow(page);
  });
});
