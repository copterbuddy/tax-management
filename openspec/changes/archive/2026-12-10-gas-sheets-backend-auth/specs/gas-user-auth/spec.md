# gas-user-auth Specification

## Purpose

Defines multi-user authentication, opaque hashed session management, password change and dev-phase password reset, and server-enforced row-level authorization across the Google Apps Script backend and React client.

## ADDED Requirements

### Requirement: Self-service user sign up creates an active account with salted password hashing

The backend SHALL allow any user to sign up with a unique email (normalized to lowercase and trimmed), a display name, and a password meeting minimum length rules (>= 8 characters). Passwords SHALL be stored only as a PBKDF2-HMAC-SHA256 hash with a unique per-user random salt, and newly created users SHALL start with role `USER` and status `ACTIVE`, returning a valid session token immediately.

#### Scenario: New user signs up with valid credentials

- **WHEN** a client submits `auth.signup` with an unregistered email, a non-empty display name, and a password of at least 8 characters
- **THEN** the backend creates a new `ACTIVE` user record with a unique `user_id`, per-user random salt, and password hash, issues a session token, and returns `{ ok: true, data: { token, expiresAt, user } }`

#### Scenario: Sign up rejects duplicate email addresses

- **WHEN** a client submits `auth.signup` with an email that already exists (case-insensitive)
- **THEN** the backend rejects the request with error code `CONFLICT` and does not create a duplicate user

### Requirement: User login verifies credentials and issues an opaque hashed session token

The backend SHALL verify credentials on `auth.login` using constant-time hash comparison and check that the account status is `ACTIVE`. On success, it SHALL issue an opaque random session token, persist only the SHA-256 hash of the token alongside `user_id` and expiration timestamp, and cache the resolved session for fast subsequent lookups.

#### Scenario: Active user logs in with correct password

- **WHEN** a client submits `auth.login` with a registered email and matching password for an `ACTIVE` account
- **THEN** the backend stores the hashed token and returns `{ ok: true, data: { token, expiresAt, user } }`

#### Scenario: Login fails for wrong password or disabled account

- **WHEN** a client submits `auth.login` with an unknown email, an incorrect password, or a `DISABLED` account
- **THEN** the backend rejects the request with error code `UNAUTHORIZED` without revealing whether the email exists

### Requirement: Session verification and logout manage active session lifecycle

The backend SHALL resolve the current authenticated user on `auth.me` from a valid non-expired, non-revoked session token, and SHALL mark the session as revoked and evict its cache entry on `auth.logout`.

#### Scenario: Valid session resolves user identity

- **WHEN** a client submits `auth.me` with a valid active session token
- **THEN** the backend returns `{ ok: true, data: { user } }` for the token's owner

#### Scenario: Logged out token is rejected on subsequent requests

- **WHEN** a client calls `auth.logout` with an active token and later sends a protected request with that same token
- **THEN** the backend rejects the subsequent request with error code `UNAUTHORIZED`

### Requirement: Authenticated users can change their password using confirmation inputs

The system SHALL allow an authenticated user to change their password via `auth.changePassword` by providing their current password and a new password confirmed across two matching password inputs. On success, the backend SHALL generate a new random salt and password hash and revoke all other sessions belonging to that user.

#### Scenario: User changes password with valid current password

- **WHEN** an authenticated user submits `auth.changePassword` with the correct current password and a valid new password
- **THEN** the backend updates the user's salt and password hash, revokes other active sessions for that user, and allows login with the new password

#### Scenario: Change password rejects incorrect current password

- **WHEN** an authenticated user submits `auth.changePassword` with an incorrect current password
- **THEN** the backend rejects the request with error code `UNAUTHORIZED` and leaves the stored password unchanged

### Requirement: Dev-phase password reset updates credentials via matching confirmation inputs with an email-verification extension point

During the dev phase (`DIRECT` reset mode), `auth.resetPassword` SHALL allow resetting a registered user's password by supplying their email and a valid new password (confirmed across two matching inputs on the client), revoking all existing sessions for that user. The API payload SHALL accept an optional `verificationCode` field so switching to `EMAIL_OTP` mode in a future phase does not break the request contract.

#### Scenario: Registered user resets password in dev-phase direct mode

- **WHEN** a client submits `auth.resetPassword` with a registered email and a valid new password while `DIRECT` reset mode is active
- **THEN** the backend replaces the user's salt and password hash, revokes all active sessions for that user, and returns `{ ok: true }`

#### Scenario: Reset password fails for unknown email

- **WHEN** a client submits `auth.resetPassword` with an email that does not exist
- **THEN** the backend rejects the request with error code `NOT_FOUND`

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
