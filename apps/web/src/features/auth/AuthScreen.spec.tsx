import '@testing-library/jest-dom';
import { render, fireEvent, waitFor, act } from '@testing-library/react';
import i18next from '@/shared/i18n';
import thAuth from '@/shared/i18n/locales/th/auth.json';
import enAuth from '@/shared/i18n/locales/en/auth.json';
import { ThemeProvider } from '@/shared/context/ThemeContext';
import { AuthScreen, type AuthScreenProps } from './AuthScreen';

function renderAuthScreen(overrides: Partial<AuthScreenProps> = {}) {
  const props: AuthScreenProps = {
    onLogin: jest.fn(),
    onSignup: jest.fn(),
    onResetPassword: jest.fn(),
    ...overrides,
  };
  const utils = render(
    <ThemeProvider>
      <AuthScreen {...props} />
    </ThemeProvider>,
  );
  return { ...utils, props };
}

beforeEach(async () => {
  localStorage.clear();
  await act(async () => {
    await i18next.changeLanguage('en');
  });
});

describe('auth i18n namespace', () => {
  it('registers all 5 namespaces and keeps th/en auth keys in parity without missing fallbacks', async () => {
    expect(i18next.options.ns).toEqual(
      expect.arrayContaining(['common', 'trade', 'remittance', 'dividend', 'auth']),
    );
    const thKeys = Object.keys(thAuth).sort();
    const enKeys = Object.keys(enAuth).sort();
    expect(thKeys).toEqual(enKeys);

    for (const lang of ['th', 'en'] as const) {
      await act(async () => {
        await i18next.changeLanguage(lang);
      });
      for (const key of enKeys) {
        const translated = i18next.t(`auth:${key}` as never, { name: 'Tester' }) as string;
        expect(translated).toBeTruthy();
        expect(translated).not.toBe(key);
        expect(translated).not.toBe(`auth:${key}`);
      }
    }
  });
});

describe('AuthScreen', () => {
  it('validates login fields and submits normalized email and password', async () => {
    const onLogin = jest.fn().mockResolvedValue(undefined);
    const { container } = renderAuthScreen({ onLogin });

    // Submitting empty form shows validation errors and does not call onLogin
    fireEvent.click(container.querySelector('button[type="submit"]')!);
    await waitFor(() => {
      expect(container.querySelectorAll('.error-msg')).toHaveLength(2);
    });
    expect(onLogin).not.toHaveBeenCalled();

    // Invalid email format
    fireEvent.change(container.querySelector('#auth-login-email')!, {
      target: { value: 'not-an-email' },
    });
    fireEvent.change(container.querySelector('#auth-login-password')!, {
      target: { value: 'secret123' },
    });
    fireEvent.click(container.querySelector('button[type="submit"]')!);
    await waitFor(() => {
      expect(container.textContent).toContain(i18next.t('auth:emailInvalid'));
    });
    expect(onLogin).not.toHaveBeenCalled();

    // Valid credentials
    fireEvent.change(container.querySelector('#auth-login-email')!, {
      target: { value: '  Alice@Example.com  ' },
    });
    fireEvent.click(container.querySelector('button[type="submit"]')!);
    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledWith({
        email: 'alice@example.com',
        password: 'secret123',
      });
    });
  });

  it('enforces 2 matching password inputs and min length in Sign Up mode', async () => {
    const onSignup = jest.fn().mockResolvedValue(undefined);
    const { container, getByRole } = renderAuthScreen({ onSignup });

    fireEvent.click(getByRole('tab', { name: i18next.t('auth:signupTab') }));

    const passwordInputs = container.querySelectorAll('input[type="password"]');
    expect(passwordInputs).toHaveLength(2);

    fireEvent.change(container.querySelector('#auth-signup-email')!, {
      target: { value: 'Bob@Example.com' },
    });
    fireEvent.change(container.querySelector('#auth-signup-display-name')!, {
      target: { value: '  Bob  ' },
    });
    fireEvent.change(container.querySelector('#auth-signup-password')!, {
      target: { value: 'short' },
    });
    fireEvent.change(container.querySelector('#auth-signup-confirm-password')!, {
      target: { value: 'short' },
    });
    fireEvent.click(container.querySelector('button[type="submit"]')!);

    await waitFor(() => {
      expect(container.textContent).toContain(i18next.t('auth:passwordMinLength'));
    });
    expect(onSignup).not.toHaveBeenCalled();

    // Mismatched confirmation password
    fireEvent.change(container.querySelector('#auth-signup-password')!, {
      target: { value: 'password123' },
    });
    fireEvent.change(container.querySelector('#auth-signup-confirm-password')!, {
      target: { value: 'password999' },
    });
    fireEvent.click(container.querySelector('button[type="submit"]')!);

    await waitFor(() => {
      expect(container.textContent).toContain(i18next.t('auth:passwordMismatch'));
    });
    expect(onSignup).not.toHaveBeenCalled();

    // Matching passwords submit successfully
    fireEvent.change(container.querySelector('#auth-signup-confirm-password')!, {
      target: { value: 'password123' },
    });
    fireEvent.click(container.querySelector('button[type="submit"]')!);

    await waitFor(() => {
      expect(onSignup).toHaveBeenCalledWith({
        email: 'bob@example.com',
        displayName: 'Bob',
        password: 'password123',
      });
    });
  });

  it('shows dev-phase notice and enforces matching password confirmation in Forgot Password mode', async () => {
    const onResetPassword = jest.fn().mockResolvedValue(undefined);
    const { container, getByText } = renderAuthScreen({ onResetPassword });

    fireEvent.click(getByText(i18next.t('auth:forgotLink')));

    const notice = container.querySelector('.auth-dev-notice[role="note"]');
    expect(notice).not.toBeNull();
    expect(notice!.textContent).toContain(i18next.t('auth:devResetNotice'));
    expect(container.querySelectorAll('input[type="password"]')).toHaveLength(2);

    fireEvent.change(container.querySelector('#auth-forgot-email')!, {
      target: { value: 'user@example.com' },
    });
    fireEvent.change(container.querySelector('#auth-forgot-new-password')!, {
      target: { value: 'newpass123' },
    });
    fireEvent.change(container.querySelector('#auth-forgot-confirm-password')!, {
      target: { value: 'different123' },
    });
    fireEvent.click(container.querySelector('button[type="submit"]')!);

    await waitFor(() => {
      expect(container.textContent).toContain(i18next.t('auth:passwordMismatch'));
    });
    expect(onResetPassword).not.toHaveBeenCalled();

    // Matching passwords reset and return to login with a status banner
    fireEvent.change(container.querySelector('#auth-forgot-confirm-password')!, {
      target: { value: 'newpass123' },
    });
    fireEvent.click(container.querySelector('button[type="submit"]')!);

    await waitFor(() => {
      expect(onResetPassword).toHaveBeenCalledWith({
        email: 'user@example.com',
        newPassword: 'newpass123',
      });
    });

    await waitFor(() => {
      expect(container.querySelector('.auth-success-banner[role="status"]')).not.toBeNull();
      expect(container.querySelector('#auth-login-email')).not.toBeNull();
    });
  });

  it('switches TH/EN language and toggles light/dark theme', async () => {
    const { container } = renderAuthScreen();

    // Switch to Thai
    const thBtn = Array.from(container.querySelectorAll('.lang-btn')).find(
      (b) => b.textContent === 'TH',
    )!;
    fireEvent.click(thBtn);

    await waitFor(() => {
      expect(localStorage.getItem('lang')).toBe('th');
      expect(container.textContent).toContain(thAuth.loginSubmit);
    });

    // Switch back to English
    const enBtn = Array.from(container.querySelectorAll('.lang-btn')).find(
      (b) => b.textContent === 'EN',
    )!;
    fireEvent.click(enBtn);

    await waitFor(() => {
      expect(localStorage.getItem('lang')).toBe('en');
      expect(container.textContent).toContain(enAuth.loginSubmit);
    });

    // Toggle theme
    const themeBefore = document.documentElement.getAttribute('data-theme');
    fireEvent.click(container.querySelector('.theme-toggle')!);
    expect(document.documentElement.getAttribute('data-theme')).not.toBe(themeBefore);
  });

  it('uses two mode tabs (Sign In | Sign Up), omits duplicate form h2, and gates dev notice in PRD', () => {
    const { container, getAllByRole, getByText } = renderAuthScreen({ buildEnv: 'PRD' });
    expect(getAllByRole('tab')).toHaveLength(2);
    expect(container.querySelector('.auth-form-title')).toBeNull();

    // Forgot Password is reached via link, and dev notice is hidden in PRD
    fireEvent.click(getByText(i18next.t('auth:forgotLink')));
    expect(container.querySelector('.auth-dev-notice')).toBeNull();
    expect(container.querySelector('.auth-form-title')?.textContent).toBe(
      i18next.t('auth:forgotTitle'),
    );

    fireEvent.click(getByText(i18next.t('auth:backToLogin')));
    expect(container.querySelector('#auth-login-email')).not.toBeNull();
  });

  it('renders error banner, clears error on mode change, and disables submit while loading', () => {
    const onClearError = jest.fn();
    const { container, getByRole, rerender } = renderAuthScreen({
      error: 'Invalid credentials',
      onClearError,
      loading: false,
    });

    const alert = container.querySelector('.validation-error[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert!.textContent).toBe('Invalid credentials');

    fireEvent.click(getByRole('tab', { name: i18next.t('auth:signupTab') }));
    expect(onClearError).toHaveBeenCalledTimes(1);

    rerender(
      <ThemeProvider>
        <AuthScreen
          onLogin={jest.fn()}
          onSignup={jest.fn()}
          onResetPassword={jest.fn()}
          loading={true}
        />
      </ThemeProvider>,
    );

    const submit = container.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit).toBeDisabled();
    expect(submit.textContent).toBe(i18next.t('auth:submitting'));
  });

  it('displays the environment deploy badge in the auth card footer rather than auth toolbar', () => {
    const { container } = renderAuthScreen();
    expect(container.querySelector('.auth-toolbar .deploy-badge')).toBeNull();
    const badge = container.querySelector('.auth-card-footer .deploy-badge');
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toContain('LOCAL');
  });
});
