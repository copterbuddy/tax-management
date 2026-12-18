// ─── Auth Slice ──────────────────────────────────────────────────────────────
// Manages user authentication session, token lifecycle, bootstrap hydration
// into ledger slices, and automatic logout/reset on UNAUTHORIZED responses.

import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { getApiClient, hasCustomApiClient, isGasRuntime } from '@/shared/api/apiClient';
import {
  isApiError,
  type ApiError,
  type AuthUser,
  type ChangePasswordPayload,
  type LoginPayload,
  type ResetPasswordPayload,
  type SignupPayload,
} from '@/shared/api/apiTypes';
import { clearStoredToken, getStoredToken, setStoredToken } from '@/shared/api/tokenStorage';
import { hydrateTrades, resetTradeState } from '@/features/trades';
import { hydrateDividends, resetDividendState } from '@/features/dividends';
import { hydrateLocks, resetFilingState } from '@/features/filing';
import { resetSyncState, seedConfirmedSnapshot } from '@/features/sync';

export type AuthStatus = 'idle' | 'checking' | 'authenticated' | 'unauthenticated';

export interface AuthError {
  code: string;
  message: string;
  unsavedCount?: number;
}

export interface AuthState {
  user: AuthUser | null;
  token: string | null;
  status: AuthStatus;
  loading: boolean;
  error: AuthError | null;
  isGasEnv: boolean;
}

function shouldHydrateFromApi(): boolean {
  return isGasRuntime() || hasCustomApiClient();
}

function resetAllLedgers(dispatch: (action: unknown) => unknown): void {
  dispatch(resetTradeState());
  dispatch(resetDividendState());
  dispatch(resetFilingState());
  dispatch(resetSyncState());
}

async function loadBootstrapAndHydrate(
  dispatch: (action: unknown) => unknown,
): Promise<{ ok: true } | { ok: false; error: ApiError }> {
  const bootRes = await getApiClient().bootstrapLoadAll();
  if (isApiError(bootRes)) {
    return { ok: false, error: bootRes.error };
  }

  dispatch(
    seedConfirmedSnapshot({
      trades: bootRes.data.trades,
      remittances: bootRes.data.remittances,
      saleMetadata: bootRes.data.saleMetadata,
      dividends: bootRes.data.dividends,
      dividendRemits: bootRes.data.dividendRemits,
      yearLocks: bootRes.data.yearLocks,
    }),
  );
  dispatch(
    hydrateTrades({
      trades: bootRes.data.trades,
      remittances: bootRes.data.remittances,
      saleMetadata: bootRes.data.saleMetadata,
    }),
  );
  dispatch(
    hydrateDividends({
      dividends: bootRes.data.dividends,
      dividendRemits: bootRes.data.dividendRemits,
    }),
  );
  dispatch(hydrateLocks(bootRes.data.yearLocks));

  return { ok: true };
}

// ─── Async Thunks ────────────────────────────────────────────────────────────

export const handleUnauthorized = createAsyncThunk<void, AuthError | void>(
  'auth/handleUnauthorized',
  async (error, { dispatch }) => {
    clearStoredToken();
    dispatch(
      authSlice.actions.unauthorized(error || { code: 'UNAUTHORIZED', message: 'Session expired' }),
    );
    resetAllLedgers(dispatch);
  },
);

export const initAuthSession = createAsyncThunk<
  { authenticated: boolean; user: AuthUser | null; token: string | null; isGasEnv: boolean },
  void,
  { rejectValue: AuthError }
>('auth/initSession', async (_arg, { dispatch, rejectWithValue }) => {
  const isGasEnv = isGasRuntime();
  const token = getStoredToken();

  if (!token) {
    return { authenticated: false, user: null, token: null, isGasEnv };
  }

  const meRes = await getApiClient().authMe();
  if (isApiError(meRes)) {
    if (meRes.error.code === 'UNAUTHORIZED') {
      clearStoredToken();
      resetAllLedgers(dispatch);
      return { authenticated: false, user: null, token: null, isGasEnv };
    }
    return rejectWithValue({ code: meRes.error.code, message: meRes.error.message });
  }

  if (shouldHydrateFromApi()) {
    const boot = await loadBootstrapAndHydrate(dispatch);
    if (boot.ok === false) {
      const bootErr = (boot as { ok: false; error: ApiError }).error;
      if (bootErr.code === 'UNAUTHORIZED') {
        clearStoredToken();
        resetAllLedgers(dispatch);
        return { authenticated: false, user: null, token: null, isGasEnv };
      }
      return rejectWithValue({ code: bootErr.code, message: bootErr.message });
    }
  }

  return {
    authenticated: true,
    user: meRes.data.user,
    token,
    isGasEnv,
  };
});

export const signupUser = createAsyncThunk<
  { user: AuthUser; token: string; isGasEnv: boolean },
  SignupPayload,
  { rejectValue: AuthError }
>('auth/signup', async (payload, { dispatch, rejectWithValue }) => {
  const res = await getApiClient().authSignup(payload);
  if (isApiError(res)) {
    return rejectWithValue({ code: res.error.code, message: res.error.message });
  }

  setStoredToken(res.data.token);

  if (shouldHydrateFromApi()) {
    const boot = await loadBootstrapAndHydrate(dispatch);
    if (boot.ok === false) {
      const bootErr = (boot as { ok: false; error: ApiError }).error;
      clearStoredToken();
      resetAllLedgers(dispatch);
      return rejectWithValue({ code: bootErr.code, message: bootErr.message });
    }
  }

  return {
    user: res.data.user,
    token: res.data.token,
    isGasEnv: isGasRuntime(),
  };
});

export const loginUser = createAsyncThunk<
  { user: AuthUser; token: string; isGasEnv: boolean },
  LoginPayload,
  { rejectValue: AuthError }
>('auth/login', async (payload, { dispatch, rejectWithValue }) => {
  const res = await getApiClient().authLogin(payload);
  if (isApiError(res)) {
    return rejectWithValue({ code: res.error.code, message: res.error.message });
  }

  setStoredToken(res.data.token);

  if (shouldHydrateFromApi()) {
    const boot = await loadBootstrapAndHydrate(dispatch);
    if (boot.ok === false) {
      const bootErr = (boot as { ok: false; error: ApiError }).error;
      clearStoredToken();
      resetAllLedgers(dispatch);
      return rejectWithValue({ code: bootErr.code, message: bootErr.message });
    }
  }

  return {
    user: res.data.user,
    token: res.data.token,
    isGasEnv: isGasRuntime(),
  };
});

export const logoutUser = createAsyncThunk<void, void>(
  'auth/logout',
  async (_arg, { dispatch }) => {
    try {
      await getApiClient().authLogout();
    } catch {
      // Best-effort remote revoke; always clear local state regardless.
    }
    clearStoredToken();
    resetAllLedgers(dispatch);
  },
);

export const changeUserPassword = createAsyncThunk<
  { changed: true },
  ChangePasswordPayload,
  { rejectValue: AuthError }
>('auth/changePassword', async (payload, { rejectWithValue }) => {
  const res = await getApiClient().authChangePassword(payload);
  if (isApiError(res)) {
    return rejectWithValue({ code: res.error.code, message: res.error.message });
  }
  return res.data;
});

export const resetUserPassword = createAsyncThunk<
  { reset: true },
  ResetPasswordPayload,
  { rejectValue: AuthError }
>('auth/resetPassword', async (payload, { rejectWithValue }) => {
  const res = await getApiClient().authResetPassword(payload);
  if (isApiError(res)) {
    return rejectWithValue({ code: res.error.code, message: res.error.message });
  }
  return res.data;
});

// ─── Slice ───────────────────────────────────────────────────────────────────

const initialState: AuthState = {
  user: null,
  token: getStoredToken(),
  status: 'idle',
  loading: false,
  error: null,
  isGasEnv: isGasRuntime(),
};

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    clearAuthError: (state) => {
      state.error = null;
    },
    unauthorized: (state, action: PayloadAction<AuthError | undefined>) => {
      state.user = null;
      state.token = null;
      state.status = 'unauthenticated';
      state.loading = false;
      state.error = action.payload ?? { code: 'UNAUTHORIZED', message: 'Session expired' };
    },
  },
  extraReducers: (builder) => {
    builder
      // initAuthSession
      .addCase(initAuthSession.pending, (state) => {
        state.status = 'checking';
        state.loading = true;
        state.error = null;
        state.isGasEnv = isGasRuntime();
      })
      .addCase(initAuthSession.fulfilled, (state, action) => {
        state.loading = false;
        state.isGasEnv = action.payload.isGasEnv;
        if (action.payload.authenticated) {
          state.status = 'authenticated';
          state.user = action.payload.user;
          state.token = action.payload.token;
          state.error = null;
        } else {
          state.status = 'unauthenticated';
          state.user = null;
          state.token = null;
        }
      })
      .addCase(initAuthSession.rejected, (state, action) => {
        state.loading = false;
        state.status = 'unauthenticated';
        state.user = null;
        state.token = null;
        state.error = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to verify session',
        };
      })
      // signupUser
      .addCase(signupUser.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(signupUser.fulfilled, (state, action) => {
        state.loading = false;
        state.status = 'authenticated';
        state.user = action.payload.user;
        state.token = action.payload.token;
        state.isGasEnv = action.payload.isGasEnv;
        state.error = null;
      })
      .addCase(signupUser.rejected, (state, action) => {
        state.loading = false;
        state.status = 'unauthenticated';
        state.error = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Sign up failed',
        };
      })
      // loginUser
      .addCase(loginUser.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.loading = false;
        state.status = 'authenticated';
        state.user = action.payload.user;
        state.token = action.payload.token;
        state.isGasEnv = action.payload.isGasEnv;
        state.error = null;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.loading = false;
        state.status = 'unauthenticated';
        state.error = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Login failed',
        };
      })
      // logoutUser
      .addCase(logoutUser.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.loading = false;
        state.status = 'unauthenticated';
        state.user = null;
        state.token = null;
        state.error = null;
      })
      .addCase(logoutUser.rejected, (state) => {
        state.loading = false;
        state.status = 'unauthenticated';
        state.user = null;
        state.token = null;
        state.error = null;
      })
      // changeUserPassword
      .addCase(changeUserPassword.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(changeUserPassword.fulfilled, (state) => {
        state.loading = false;
        state.error = null;
      })
      .addCase(changeUserPassword.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Password change failed',
        };
      })
      // resetUserPassword
      .addCase(resetUserPassword.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(resetUserPassword.fulfilled, (state) => {
        state.loading = false;
        state.error = null;
      })
      .addCase(resetUserPassword.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Password reset failed',
        };
      });
  },
});

export const { clearAuthError } = authSlice.actions;

// ─── Selectors ───────────────────────────────────────────────────────────────

export const selectAuthUser = (state: { auth: AuthState }): AuthUser | null => state.auth.user;
export const selectAuthToken = (state: { auth: AuthState }): string | null => state.auth.token;
export const selectAuthStatus = (state: { auth: AuthState }): AuthStatus => state.auth.status;
export const selectAuthLoading = (state: { auth: AuthState }): boolean => state.auth.loading;
export const selectAuthError = (state: { auth: AuthState }): AuthError | null => state.auth.error;
export const selectIsAuthenticated = (state: { auth: AuthState }): boolean =>
  state.auth.status === 'authenticated';
export const selectIsGasEnv = (state: { auth: AuthState }): boolean => state.auth.isGasEnv;

export default authSlice.reducer;
