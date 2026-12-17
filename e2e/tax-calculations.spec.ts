import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { SEED_DIVIDENDS, SEED_GAINS, SEED_TRADES } from './fixtures';

async function seedCleanLedger(page: Page) {
  await page.addInitScript(
    ({ trades, gains, dividends }) => {
      // Seed once per test context; reload() keeps browser's live localStorage edits.
      if (!window.sessionStorage.getItem('__e2e_seeded')) {
        window.localStorage.setItem('tax_tracker_trades', JSON.stringify(trades));
        window.localStorage.setItem('tax_tracker_gains', JSON.stringify(gains));
        window.localStorage.setItem('tax_tracker_dividends', JSON.stringify(dividends));
        window.localStorage.setItem('lang', 'en');
        window.sessionStorage.setItem('__e2e_seeded', '1');
      }
    },
    {
      trades: SEED_TRADES,
      gains: SEED_GAINS,
      dividends: SEED_DIVIDENDS,
    },
  );
}

test.describe('Real-browser calculation parity, guards & reload persistence (Task 12.3)', () => {
  test.beforeEach(async ({ page }) => {
    await seedCleanLedger(page);
  });

  test('fractional US dividend ($10.15, 15% WHT) "Remit All" with 4-decimal FX 32.0355 & DividendForm edit recalc persist across reload', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    await page.goto('/#dividends');

    // Edit unremitted NVDA dividend (25 -> 100 gross, 15% WHT -> 85.00 net)
    if (isMobile) {
      const nvdaCard = page.locator('.trade-cards .trade-card', { hasText: 'NVDA' });
      await nvdaCard.locator('button[aria-label="Edit"]').click();
    } else {
      const nvdaRow = page.locator('.trade-table tbody tr.trade-row', { hasText: 'NVDA' });
      await nvdaRow.locator('button[aria-label="Edit"]').click();
    }
    await page.locator('#div-gross').fill('100');
    await page.locator('button[type="submit"]').click();

    await expect(
      isMobile
        ? page.locator('.trade-cards .trade-card', { hasText: 'NVDA' })
        : page.locator('.trade-table tbody tr.trade-row', { hasText: 'NVDA' }),
    ).toContainText('$85.00');

    // Add US fractional dividend: $10.15 gross, 15% WHT -> $8.6275 net
    await page.getByRole('button', { name: /Record Dividend/i }).click();
    await page.locator('#div-date').fill('2026-04-10');
    await page.locator('#div-symbol').selectOption('AAPL');
    await page.locator('#div-gross').fill('10.15');
    await page.locator('#div-fx').fill('35');
    await page.locator('button[type="submit"]').click();

    // Find new $10.15 AAPL dividend row/card and click Remit
    if (isMobile) {
      const card = page.locator('.trade-cards .trade-card', { hasText: '$10.15' });
      await expect(card).toBeVisible();
      await card.getByRole('button', { name: /Remit/i }).click();
    } else {
      const row = page.locator('.trade-table tbody tr.trade-row', { hasText: '$10.15' });
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: /Remit/i }).click();
    }

    // "Remit All" fills exact unrounded fractional net amount $8.6275 + 4-decimal FX 32.0355
    await page.locator('button[title="Remit All"]').click();
    await expect(page.locator('#dremit-amount')).toHaveValue('8.6275');
    await page.locator('#dremit-date').fill('2026-04-15');
    await page.locator('#dremit-fx').fill('32.0355');
    await page.locator('button[type="submit"]').click();

    // Verify ฿325.16 Gross PND 90 / ฿276.39 Net / ฿48.77 Credit / 32.0355 FX & survive reload
    await page.reload();
    await expect(page.locator('.kpi-grid .kpi-card').nth(1)).toContainText('฿667.97');

    if (isMobile) {
      const card = page.locator('.trade-cards .trade-card', { hasText: '$10.15' });
      await card.getByRole('button', { name: /Remittance History/i }).click();
      await expect(card.locator('.mobile-remittance-history')).toContainText('32.0355');
      await expect(card.locator('.mobile-remittance-history')).toContainText('฿325.16');
      await expect(card.locator('.mobile-remittance-history')).toContainText('฿276.39');
      await expect(card.locator('.mobile-remittance-history')).toContainText('฿48.77');
    } else {
      const row = page.locator('.trade-table tbody tr.trade-row', { hasText: '$10.15' });
      await expect(row).toContainText('฿325.16');
      await expect(row).toContainText('฿276.39');
      await expect(row).toContainText('฿48.77');
      await row.locator('.row-expand-btn').click();
      await expect(page.locator('.remittance-history-row', { hasText: '32.0355' })).toBeVisible();
    }
  });

  test('accumulates repeated partial reinvestments, enforces BUY/SELL delete guards, preserves docRef on RemitForm edit, and verifies cross-view numeric parity + CSV', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    await page.goto('/');

    // 1. BUY/SELL delete guards stay intact with warning toast (no confirm modal)
    const buyDel = isMobile
      ? page.locator('.trade-cards .trade-card.card-buy .btn-delete').first()
      : page.locator('.trade-table tbody tr.row-buy .btn-delete').first();
    await buyDel.click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.locator('.toast-banner[role="alert"]')).toBeVisible();

    const sellDel = isMobile
      ? page.locator('.trade-cards .trade-card.card-sell .btn-delete').first()
      : page.locator('.trade-table tbody tr.row-sell .btn-delete').first();
    await sellDel.click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.locator('.toast-banner[role="alert"]')).toBeVisible();

    // 2. Repeated partial reinvestment accumulation: +50 then +30 => $80.00 reinvested, $117.89 remaining
    const outstanding = page.locator('details.outstanding-proceeds');
    await outstanding.locator('summary').click();
    await outstanding
      .getByRole('button', { name: /Reinvest/i })
      .first()
      .click();
    await page.locator('#mark-reinvested-amount').fill('50');
    await page.locator('[role="dialog"] button[type="submit"]').click();
    await expect(outstanding).toContainText('$147.89');

    await outstanding
      .getByRole('button', { name: /Reinvest/i })
      .first()
      .click();
    await page.locator('#mark-reinvested-amount').fill('30');
    await page.locator('[role="dialog"] button[type="submit"]').click();
    await expect(outstanding).toContainText('$117.89');

    // Journey Stage 2 must reflect accumulated $80.00 reinvested across reload
    await page.reload();
    const journey = page.locator('details.proceeds-journey');
    await journey.locator('summary').click();
    await expect(journey).toContainText('$80.00');
    await expect(journey).toContainText('$117.89');

    // 3. Remittance docRef attachment + RemitForm edit preserving docRef & locked selector
    await page.locator('.tab-btn').nth(2).click();
    const remitScope = isMobile ? page.locator('.trade-cards') : page.locator('.remit-log-table');
    await remitScope.locator('.doc-link').first().click();
    await page.getByLabel(/Document URL/i).fill('https://example.com/e2e-slip.pdf');
    await page.locator('[role="dialog"] button[type="submit"]').click();
    await expect(remitScope.locator('.doc-link.has-doc').first()).toBeVisible();

    await remitScope.locator('button[aria-label="Edit"]').first().click();
    await expect(page.locator('#remit-trade')).toBeDisabled();
    await page.locator('#remit-amount').fill('310');
    await page.locator('[role="dialog"] button[type="submit"]').click();

    await expect(remitScope).toContainText('$310.00');
    await expect(remitScope.locator('.doc-link.has-doc').first()).toBeVisible();

    // Reload and verify docRef & edited remittance amount survived + capture RemittanceLog total
    await page.reload();
    await page.locator('.tab-btn').nth(2).click();
    const logAfterReload = isMobile
      ? page.locator('.trade-cards')
      : page.locator('.remit-log-table');
    await expect(logAfterReload).toContainText('$310.00');
    await expect(logAfterReload.locator('.doc-link.has-doc').first()).toBeVisible();

    // Cross-view parity check:
    // RemittanceLog sorts newest-first: Remit 2 edited (200 -> 310 * 34.5) + Remit 1 (300 * 34.5) = $610.00
    // Capital Gain THB = ฿5,926.25; DividendTab Gross PND 90 = ฿4,128.00; Total Assessable = ฿10,054.25
    if (isMobile) {
      await expect(page.locator('.remit-cards-summary')).toContainText('$610.00');
      await expect(page.locator('.remit-cards-summary')).toContainText('฿5,926.25');
    } else {
      await expect(page.locator('.remit-log-table tfoot')).toContainText('$610.00');
      await expect(page.locator('.remit-log-table tfoot')).toContainText('฿5,926.25');
    }

    await page.locator('.tab-btn').nth(0).click();
    await expect(page.locator('.kpi-grid .kpi-card').nth(0)).toContainText('฿5,926.25');
    if (isMobile) {
      await expect(page.locator('.trade-cards .trade-card.card-sell')).toContainText('฿5,926.25');
    } else {
      await expect(page.locator('.trade-table tbody tr.row-sell')).toContainText('฿5,926.25');
    }
    const j2 = page.locator('details.proceeds-journey');
    await j2.locator('summary').click();
    await expect(j2).toContainText('฿5,926.25');

    // FilingSummarySheet + CSV export match all views identically
    await page.locator('.filing-summary-btn').click();
    const filingModal = page.getByRole('dialog');
    await expect(filingModal).toContainText('฿4,128.00');
    await expect(filingModal).toContainText('฿619.20');
    await expect(filingModal).toContainText('฿5,926.25');
    await expect(filingModal).toContainText('฿10,054.25');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      filingModal.locator('.btn-primary').click(),
    ]);
    const csvPath = await download.path();
    expect(csvPath).toBeTruthy();
    const csv = fs.readFileSync(csvPath!, 'utf8');
    expect(csv).toContain('4128.00');
    expect(csv).toContain('5926.25');
    expect(csv).toContain('10054.25');
    expect(csv).toContain('619.20');
  });
});
