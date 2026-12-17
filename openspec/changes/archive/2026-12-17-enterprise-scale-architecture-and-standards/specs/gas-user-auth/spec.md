# gas-user-auth Delta

## MODIFIED Requirements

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
