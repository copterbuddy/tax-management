export interface AuthUser {
  userId: string;
  email: string;
  displayName: string;
  role: 'USER' | 'ADMIN';
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export interface SignupPayload {
  email: string;
  password: string;
  displayName: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface ResetPasswordPayload {
  email: string;
  newPassword: string;
  verificationCode?: string;
}

export interface AuthActionMap {
  'auth.signup': { req: SignupPayload; res: AuthSessionResponse };
  'auth.login': { req: LoginPayload; res: AuthSessionResponse };
  'auth.me': { req: Record<string, never>; res: { user: AuthUser } };
  'auth.logout': { req: Record<string, never>; res: { loggedOut: true } };
  'auth.changePassword': { req: ChangePasswordPayload; res: { changed: true } };
  'auth.resetPassword': { req: ResetPasswordPayload; res: { reset: true } };
}
