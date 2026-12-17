import { expect, test } from '@playwright/test';

test.describe('Mocked-GAS Auth, Optimistic Sync & Filing Lock E2E (Task 14.1)', () => {
  test('logs in via GAS RPC, detects optimistic sync CONFLICT rollback, and locks filing year', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const mockUser = {
        userId: 'u_gas_1',
        username: 'gasuser',
        email: 'gasuser@example.com',
        displayName: 'GAS User',
        role: 'USER',
        status: 'ACTIVE',
      };

      const trades = [
        {
          id: 't_buy_1',
          date: '2026-01-10',
          symbol: 'AAPL',
          type: 'BUY',
          provider: 'Dime',
          quantity: 10,
          priceUSD: 100,
          commissionUSD: 1,
          exchangeFeeUSD: 0,
          tafFeeUSD: 0,
          commissionRebateUSD: 0,
          vatUSD: 0,
        },
      ];

      let failNextLock = true;
      const yearLocks: Record<string, unknown> = {};

      type Runner = {
        withSuccessHandler: (fn: (res: unknown) => void) => Runner;
        withFailureHandler: (fn: (err: unknown) => void) => Runner;
        api: (rawReq: unknown) => void;
      };

      function createRunner(): Runner {
        let onSuccess: ((res: unknown) => void) | null = null;
        let onFailure: ((err: unknown) => void) | null = null;

        const runner: Runner = {
          withSuccessHandler(fn) {
            onSuccess = fn;
            return runner;
          },
          withFailureHandler(fn) {
            onFailure = fn;
            return runner;
          },
          api(rawReq: unknown) {
            try {
              const req = (typeof rawReq === 'string' ? JSON.parse(rawReq) : rawReq) as {
                action: string;
                payload?: Record<string, unknown>;
              };
              const reply = (data: unknown) => {
                setTimeout(() => onSuccess?.(JSON.stringify({ ok: true, data })), 10);
              };
              const fail = (code: string, message: string) => {
                setTimeout(
                  () => onSuccess?.(JSON.stringify({ ok: false, error: { code, message } })),
                  10,
                );
              };

              switch (req.action) {
                case 'auth.me':
                  fail('UNAUTHORIZED', 'Not signed in');
                  return;
                case 'auth.login':
                  reply({
                    token: 'mock_gas_token',
                    expiresAt: '2099-01-01T00:00:00.000Z',
                    user: mockUser,
                  });
                  return;
                case 'bootstrap.loadAll':
                  reply({
                    trades,
                    remittances: [],
                    saleMetadata: [],
                    dividends: [],
                    dividendRemits: [],
                    yearLocks,
                  });
                  return;
                case 'yearLocks.lock': {
                  if (failNextLock) {
                    failNextLock = false;
                    fail('CONFLICT', 'Mocked remote lock conflict');
                    return;
                  }
                  const year = Number(req.payload?.year);
                  const lockObj = {
                    year,
                    lockedAt: String(req.payload?.lockedAt ?? new Date().toISOString()),
                    figures: req.payload?.figures,
                  };
                  yearLocks[String(year)] = lockObj;
                  reply(lockObj);
                  return;
                }
                default:
                  reply({ ok: true });
              }
            } catch (err) {
              onFailure?.(err);
            }
          },
        };
        return runner;
      }

      (window as unknown as { google: { script: { run: Runner } } }).google = {
        script: {
          run: createRunner(),
        },
      };
    });

    await page.goto('/');

    // Should render AuthScreen because no GAS session token is stored
    await expect(page.getByLabel(/Email|อีเมล/i)).toBeVisible();
    await page.getByLabel(/Email|อีเมล/i).fill('gasuser@example.com');
    await page.getByLabel(/Password|รหัสผ่าน/i).fill('Secret123!');
    await page
      .getByRole('button', { name: /Sign In|เข้าสู่ระบบ/i })
      .last()
      .click();

    // Dashboard loads bootstrapped trade (desktop table or mobile card)
    await expect(page.getByRole('tablist')).toBeVisible();
    await expect(page.locator('text=AAPL >> visible=true').first()).toBeVisible();

    // Trigger Filing Year Lock -> first attempt fails with CONFLICT -> SyncErrorDialog (alertdialog) appears
    await page.locator('.filing-summary-btn').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: /Lock|ล็อก/i }).click();

    // SyncErrorDialog (role="alertdialog") shows rollback notice; dismiss and lock again (succeeds on 2nd attempt)
    const alertDialog = page.getByRole('alertdialog');
    await expect(alertDialog).toBeVisible();
    await alertDialog.locator('.sync-error-actions .btn-secondary').click();
    await expect(alertDialog).toBeHidden();

    // Retry locking the filing year -> succeeds and marks the year locked
    await page.getByRole('button', { name: /Lock|ล็อก/i }).click();
    await expect(alertDialog).toBeHidden();
  });
});
