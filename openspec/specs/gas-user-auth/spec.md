# gas-user-auth Specification

## Purpose

Defines multi-user authentication, opaque hashed session management, password change and dev-phase password reset, and server-enforced row-level authorization across the Google Apps Script backend and React client.

## Requirements

### Requirement: Self-service user sign up creates an active account with salted password hashing

The backend SHALL allow any user to sign up with a unique email (normalized to lowercase and trimmed), a display name, and a password meeting minimum length rules (>= 8 characters). Passwords SHALL be stored only as a PBKDF2-HMAC-SHA256 hash with a unique per-user random salt, and newly created users SHALL start with role `USER` and status `ACTIVE`, returning a valid session token immediately.

#### Scenario: New user signs up with valid credentials

- **WHEN** a client submits `auth.signup` with an unregistered email, a non-empty display name, and a password of at least 8 characters
- **THEN** the backend creates a new `ACTIVE` user record with a unique `user_id`, per-user random salt, and password hash, issues a session token, and returns `{ ok: true, data: { token, expiresAt, user } }`

#### Scenario: Sign up rejects duplicate email addresses

- **WHEN** a client submits `auth.signup` with an email that already exists (case-insensitive)
- **THEN** the backend rejects the request with error code `CONFLICT` and does not create a duplicate user

### Requirement: User login verifies credentials and issues an opaque hashed session token

The backend SHALL verify `auth.login` credentials using constant-time hash comparison, execute constant-time dummy PBKDF2 work on unknown emails, store versioned PBKDF2 iteration metadata alongside password hashes, verify `ACTIVE` account status, and issue an opaque SHA-256-hashed session token.

#### Scenario: Active user logs in with correct password

- **WHEN** a client submits `auth.login` with a registered email and matching password for an `ACTIVE` account
- **THEN** the backend stores the hashed token and returns `{ ok: true, data: { token, expiresAt, user } }`

#### Scenario: Login fails for wrong password or disabled account

- **WHEN** a client submits `auth.login` with an unknown email, an incorrect password, or a `DISABLED` account
- **THEN** the backend executes constant-time PBKDF2 work (including dummy work on unknown emails) and rejects with `UNAUTHORIZED` without revealing whether the email exists

#### Scenario: Versioned PBKDF2 hash metadata verifies existing and upgraded hashes

- **WHEN** a user logs in with a password hash carrying `v1:<iterations>:<salt>:<hash>` metadata (or legacy format)
- **THEN** `crypto.ts` verifies credentials using the hash's recorded iteration count cleanly

### Requirement: Session verification and logout manage active session lifecycle

The backend SHALL resolve active sessions on `auth.me` and protected actions directly under `ScriptLock` against authoritative `sessions` and `users.status === 'ACTIVE'` records without dead write-only `CacheService` calls or misleading cache comments, SHALL prune stale sessions periodically, SHALL minimize lock contention during PBKDF2 hashing, and SHALL revoke sessions on `auth.logout`.

#### Scenario: Valid session resolves user identity

- **WHEN** a client submits `auth.me` with a valid active session token for an `ACTIVE` account
- **THEN** the backend returns `{ ok: true, data: { user } }` for the token's owner

#### Scenario: Disabling a user account rejects previously cached active sessions immediately

- **WHEN** an account logs in and is subsequently set to `DISABLED` in `users`
- **THEN** subsequent `auth.me` and ledger requests immediately fail with `UNAUTHORIZED` via authoritative lock-safe sheet verification

#### Scenario: Logged out token is rejected on subsequent requests

- **WHEN** a client calls `auth.logout`, `auth.changePassword`, or `auth.resetPassword` concurrently with an in-flight `resolveSession`
- **THEN** `ScriptLock` serializes session resolution and revocation cleanly and subsequent requests fail with `UNAUTHORIZED`

#### Scenario: Session verification operates deterministically without dead cache writes

- **WHEN** `resolveSession` executes
- **THEN** no unused `CacheService.put()` calls or stale cache assumptions exist in `authService.ts`

### Requirement: Authenticated users can change their password using confirmation inputs

The system SHALL allow an authenticated user to change their password via `auth.changePassword` by providing their current password and a new password confirmed across two matching password inputs. On success, the backend SHALL generate a new random salt and password hash and revoke all other sessions belonging to that user.

#### Scenario: User changes password with valid current password

- **WHEN** an authenticated user submits `auth.changePassword` with the correct current password and a valid new password
- **THEN** the backend updates the user's salt and password hash, revokes other active sessions for that user, and allows login with the new password

#### Scenario: Change password rejects incorrect current password

- **WHEN** an authenticated user submits `auth.changePassword` with an incorrect current password
- **THEN** the backend rejects the request with error code `UNAUTHORIZED` and leaves the stored password unchanged

### Requirement: Dev-phase password reset updates credentials via matching confirmation inputs with an email-verification extension point

`auth.resetPassword` SHALL fail closed by defaulting `PASSWORD_RESET_MODE` to `'DISABLED'`, reject unconfigured `'EMAIL_OTP'` cleanly, allow `'DIRECT'` resets only when explicitly enabled in non-production environments for `'ACTIVE'` users, and deployment documentation SHALL align strictly with `'DISABLED'` in production.

#### Scenario: Unset PASSWORD_RESET_MODE fails closed

- **WHEN** `PASSWORD_RESET_MODE` is unset or `'DISABLED'` in production
- **THEN** `auth.resetPassword` rejects requests with `FORBIDDEN` rather than allowing unauthenticated password resets

#### Scenario: Registered user resets password in dev-phase direct mode

- **WHEN** a client submits `auth.resetPassword` with a registered `ACTIVE` email and a valid new password while `PASSWORD_RESET_MODE` is explicitly `'DIRECT'`
- **THEN** the backend replaces the user's salt and password hash, revokes all active sessions for that user, and returns `{ ok: true }`

#### Scenario: Reset password fails for unknown email

- **WHEN** a client submits `auth.resetPassword` in `'DIRECT'` mode with an unknown email or `DISABLED` account
- **THEN** the backend rejects the request with `NOT_FOUND` (or `UNAUTHORIZED`/`FORBIDDEN` for disabled accounts)

#### Scenario: Unconfigured EMAIL_OTP mode is rejected cleanly and docs match fail-closed default

- **WHEN** `PASSWORD_RESET_MODE` is set to `'EMAIL_OTP'` without an OTP email provider or deployment documentation is reviewed
- **THEN** `auth.resetPassword` rejects cleanly and documentation specifies `'DISABLED'` as the production default

### Requirement: Every protected backend action enforces server-derived identity and row-level ownership

Every non-public backend action SHALL authenticate the session token server-side to derive `ctx.userId`, SHALL ignore any client-supplied `userId` field, and SHALL verify that every read, update, or delete touches only records where `row.user_id === ctx.userId`.

#### Scenario: Unauthenticated request to a protected action is rejected

- **WHEN** a client invokes a protected ledger action with a missing, expired, or invalid token
- **THEN** the backend returns `{ ok: false, error: { code: "UNAUTHORIZED" } }` without reading or mutating ledger rows

#### Scenario: User cannot access or modify another user's record

- **WHEN** authenticated User B calls an update or delete action passing a record ID owned by User A
- **THEN** the backend refuses the operation with `NOT_FOUND` or `FORBIDDEN` and leaves User A's data untouched

### Requirement: Client stores session tokens with iframe-safe fallback and gates the dashboard

In the Google Apps Script runtime, the frontend SHALL persist the session token in `localStorage` with automatic fallback to `sessionStorage` and in-memory storage if browser iframe restrictions block storage access. Unauthenticated users SHALL be presented with a localized Auth screen (Login, Sign Up, Forgot Password) before accessing the Dashboard, and an `UNAUTHORIZED` response from any backend call SHALL clear the session and return the user to Login.

#### Scenario: Expired token during a ledger action returns user to Login

- **WHEN** a logged-in user triggers a backend action and receives error code `UNAUTHORIZED`
- **THEN** the frontend clears the stored session token and in-memory ledger state and displays the Login screen
