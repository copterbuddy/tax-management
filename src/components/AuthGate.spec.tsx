import fs from 'node:fs';
import path from 'node:path';
import '@testing-library/jest-dom';
import { render, fireEvent, waitFor, act } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import i18next from '../i18n/index';
import { ThemeProvider } from '../context/ThemeContext';
import authReducer, { handleUnauthorized } from '../store/authSlice';
import tradeReducer from '../store/tradeSlice';
import dividendReducer from '../store/dividendSlice';
import filingReducer from '../store/filingSlice';
import { resetApiClient, setApiClient } from '../services/apiClient';
import { clearStoredToken, setStoredToken } from '../services/tokenStorage';
import type { ApiClient, AuthUser, BootstrapData } from '../services/apiTypes';
import { AuthGate } from './AuthGate';

const EMPTY_BOOTSTRAP: BootstrapData = {
  trades: [],
  remittances: [],
  saleMetadata: [],
  dividends: [],
  dividendRemits: [],
  yearLocks: {},
};

const TEST_USER: AuthUser = {
  userId: 'u1',
  email: 'alice@example.com',
  displayName: 'Alice',
  role: 'USER',
};

function createTestStore() {
  return configureStore({
    reducer: {
      auth: authReducer,
      trade: tradeReducer,
      dividend: dividendReducer,
      filing: filingReducer,
    },
  });
}

function createMockApiClient(overrides: Partial<ApiClient> = {}): ApiClient {
  const notImplemented = jest.fn().mockResolvedValue({ ok: true, data: {} });
  return {
    call: notImplemented,
    authSignup: jest.fn().mockResolvedValue({
      ok: true,
      data: { token: 'tok-signup', expiresAt: '2099-01-01T00:00:00Z', user: TEST_USER },
    }),
    authLogin: jest.fn().mockResolvedValue({
      ok: true,
      data: { token: 'tok-login', expiresAt: '2099-01-01T00:00:00Z', user: TEST_USER },
    }),
    authMe: jest.fn().mockResolvedValue({ ok: true, data: { user: TEST_USER } }),
    authLogout: jest.fn().mockResolvedValue({ ok: true, data: { loggedOut: true } }),
    authChangePassword: jest.fn().mockResolvedValue({ ok: true, data: { changed: true } }),
    authResetPassword: jest.fn().mockResolvedValue({ ok: true, data: { reset: true } }),
    bootstrapLoadAll: jest.fn().mockResolvedValue({ ok: true, data: EMPTY_BOOTSTRAP }),
    tradesCreate: notImplemented,
    tradesUpdate: notImplemented,
    tradesDelete: notImplemented,
    tradesImportBulk: notImplemented,
    tradesClearAll: notImplemented,
    remittancesCreate: notImplemented,
    remittancesUpdate: notImplemented,
    remittancesDelete: notImplemented,
    remittancesSetDocRef: notImplemented,
    saleMetaUpsert: notImplemented,
    dividendsCreate: notImplemented,
    dividendsUpdate: notImplemented,
    dividendsDelete: notImplemented,
    dividendsImportBulk: notImplemented,
    dividendsClearAll: notImplemented,
    dividendRemitsCreate: notImplemented,
    dividendRemitsDelete: notImplemented,
    dividendRemitsSetDocRef: notImplemented,
    yearLocksLock: notImplemented,
    yearLocksUnlock: notImplemented,
    ...overrides,
  };
}

const originalScrollTo = window.scrollTo;

beforeEach(async () => {
  localStorage.clear();
  clearStoredToken();
  resetApiClient();
  Object.defineProperty(window, 'scrollTo', {
    configurable: true,
    writable: true,
    value: jest.fn(),
  });
  await act(async () => {
    await i18next.changeLanguage('en');
  });
});

afterEach(() => {
  resetApiClient();
  clearStoredToken();
  Object.defineProperty(window, 'scrollTo', {
    configurable: true,
    writable: true,
    value: originalScrollTo,
  });
});

describe('AuthGate', () => {
  it('renders children directly in local non-GAS runtime without blocking on auth', () => {
    const mockClient = createMockApiClient();
    setApiClient(mockClient);
    const store = createTestStore();

    const { getByTestId } = render(
      <ThemeProvider>
        <Provider store={store}>
          <AuthGate forceGasRuntime={false}>
            <div data-testid="protected-content">Dashboard Content</div>
          </AuthGate>
        </Provider>
      </ThemeProvider>,
    );

    expect(getByTestId('protected-content')).toBeInTheDocument();
    expect(mockClient.authMe).not.toHaveBeenCalled();
  });

  it('shows AuthScreen in GAS runtime when no session token is stored', async () => {
    const mockClient = createMockApiClient();
    setApiClient(mockClient);
    const store = createTestStore();

    const { container, queryByTestId } = render(
      <ThemeProvider>
        <Provider store={store}>
          <AuthGate forceGasRuntime={true}>
            <div data-testid="protected-content">Dashboard Content</div>
          </AuthGate>
        </Provider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(container.querySelector('#auth-login-email')).not.toBeNull();
    });
    expect(queryByTestId('protected-content')).toBeNull();
  });

  it('shows loading state while verifying token in GAS runtime, then reveals children', async () => {
    let resolveAuthMe!: (value: { ok: true; data: { user: AuthUser } }) => void;
    const authMePromise = new Promise<{ ok: true; data: { user: AuthUser } }>((resolve) => {
      resolveAuthMe = resolve;
    });

    const mockClient = createMockApiClient({
      authMe: jest.fn().mockReturnValue(authMePromise),
    });
    setApiClient(mockClient);
    setStoredToken('existing-token');
    const store = createTestStore();

    const { container, queryByTestId } = render(
      <ThemeProvider>
        <Provider store={store}>
          <AuthGate forceGasRuntime={true}>
            <div data-testid="protected-content">Dashboard Content</div>
          </AuthGate>
        </Provider>
      </ThemeProvider>,
    );

    expect(container.querySelector('.auth-gate-loading[role="status"]')).not.toBeNull();
    expect(queryByTestId('protected-content')).toBeNull();

    await act(async () => {
      resolveAuthMe({ ok: true, data: { user: TEST_USER } });
    });

    await waitFor(() => {
      expect(queryByTestId('protected-content')).toBeInTheDocument();
    });
    expect(mockClient.bootstrapLoadAll).toHaveBeenCalledTimes(1);
  });

  it('authenticates via AuthScreen login and returns to AuthScreen on UNAUTHORIZED', async () => {
    const mockClient = createMockApiClient();
    setApiClient(mockClient);
    const store = createTestStore();

    const { container, queryByTestId } = render(
      <ThemeProvider>
        <Provider store={store}>
          <AuthGate forceGasRuntime={true}>
            <div data-testid="protected-content">Dashboard Content</div>
          </AuthGate>
        </Provider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(container.querySelector('#auth-login-email')).not.toBeNull();
    });

    fireEvent.change(container.querySelector('#auth-login-email')!, {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(container.querySelector('#auth-login-password')!, {
      target: { value: 'password123' },
    });
    fireEvent.click(container.querySelector('button[type="submit"]')!);

    await waitFor(() => {
      expect(queryByTestId('protected-content')).toBeInTheDocument();
    });

    // Simulate an expired session during a protected call
    await act(async () => {
      await store.dispatch(handleUnauthorized({ code: 'UNAUTHORIZED', message: 'Expired' }));
    });

    await waitFor(() => {
      expect(queryByTestId('protected-content')).toBeNull();
      expect(container.querySelector('#auth-login-email')).not.toBeNull();
      expect(container.querySelector('.validation-error[role="alert"]')?.textContent).toBe(
        i18next.t('auth:errorUnauthorized'),
      );
    });
  });

  it('blurs active input and resets scroll position upon transitioning to authenticated', async () => {
    const mockClient = createMockApiClient();
    setApiClient(mockClient);
    const store = createTestStore();

    const scrollToSpy = jest.fn();
    const originalScrollTo = window.scrollTo;
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      writable: true,
      value: scrollToSpy,
    });

    try {
      const { container, queryByTestId } = render(
        <ThemeProvider>
          <Provider store={store}>
            <AuthGate forceGasRuntime={true}>
              <div data-testid="protected-content">Dashboard Content</div>
            </AuthGate>
          </Provider>
        </ThemeProvider>,
      );

      await waitFor(() => {
        expect(container.querySelector('#auth-login-email')).not.toBeNull();
      });

      const emailInput = container.querySelector('#auth-login-email') as HTMLInputElement;
      const passwordInput = container.querySelector('#auth-login-password') as HTMLInputElement;

      fireEvent.change(emailInput, { target: { value: 'alice@example.com' } });
      fireEvent.change(passwordInput, { target: { value: 'password123' } });

      // Simulate focused password input with mobile keyboard open and scrolled viewport
      passwordInput.focus();
      expect(document.activeElement).toBe(passwordInput);
      const blurSpy = jest.spyOn(passwordInput, 'blur');

      document.body.scrollTop = 240;
      document.documentElement.scrollTop = 240;

      fireEvent.submit(container.querySelector('form.auth-form')!);

      await waitFor(() => {
        expect(queryByTestId('protected-content')).toBeInTheDocument();
      });

      expect(blurSpy).toHaveBeenCalled();
      expect(document.body.scrollTop).toBe(0);
      expect(document.documentElement.scrollTop).toBe(0);
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
    } finally {
      Object.defineProperty(window, 'scrollTo', {
        configurable: true,
        writable: true,
        value: originalScrollTo,
      });
    }
  });
});

describe('Mobile post-login scroll stylesheet safeguards', () => {
  const baseCss = fs.readFileSync(
    path.resolve(__dirname, '../../apps/web/src/shared/styles/base.css'),
    'utf8',
  );
  const componentsCss = fs.readFileSync(
    path.resolve(__dirname, '../../apps/web/src/shared/styles/components.css'),
    'utf8',
  );

  it('does not make .dashboard-header sticky or fixed on mobile', () => {
    expect(componentsCss).not.toMatch(/\.dashboard-header\s*\{[^}]*position\s*:\s*(sticky|fixed)/i);
  });

  it('configures html, body, and #root as an iframe-safe vertical scroll container', () => {
    expect(baseCss).toMatch(/html\s*\{[^}]*height\s*:\s*100%[^}]*overflow\s*:\s*hidden/);
    expect(baseCss).toMatch(
      /body\s*\{[^}]*height\s*:\s*100%[^}]*overflow-y\s*:\s*auto[^}]*-webkit-overflow-scrolling\s*:\s*touch[^}]*overscroll-behavior-y\s*:\s*contain/,
    );
    expect(baseCss).toMatch(/#root\s*\{[^}]*min-height\s*:\s*100%/);
  });
});
