## MODIFIED Requirements

### Requirement: Session verification and logout manage active session lifecycle

The backend SHALL resolve the current authenticated user on `auth.me` and protected actions from a valid non-expired, non-revoked session token belonging to an `ACTIVE` user (`users.status === 'ACTIVE'`), SHALL prevent disabled accounts or revoked sessions from remaining valid via cached entries (without a 1-hour stale `CacheService` bypass or lock-free cache-repopulation race), SHALL prune expired/revoked `sessions` rows periodically, SHALL minimize global `ScriptLock` contention during heavy PBKDF2 hashing, and SHALL mark the session as revoked and evict/invalidate its cache entry on `auth.logout`.

#### Scenario: Valid session resolves user identity

- **WHEN** a client submits `auth.me` with a valid active session token for an `ACTIVE` account
- **THEN** the backend returns `{ ok: true, data: { user } }` for the token's owner

#### Scenario: Disabling a user account rejects previously cached active sessions immediately

- **WHEN** an account logs in (populating session cache) and is subsequently set to `DISABLED`
- **THEN** subsequent `auth.me` and ledger requests using that cached token immediately fail with `UNAUTHORIZED`

#### Scenario: Logged out token is rejected on subsequent requests

- **WHEN** a client calls `auth.logout`, `auth.changePassword`, or `auth.resetPassword` concurrently with an in-flight `resolveSession`
- **THEN** the revoked token cannot be written back into `CacheService` and subsequent requests fail with `UNAUTHORIZED`

### Requirement: Dev-phase password reset updates credentials via matching confirmation inputs with an email-verification extension point

`auth.resetPassword` SHALL fail closed by defaulting `PASSWORD_RESET_MODE` to `'DISABLED'` when unset (rejecting password resets with `FORBIDDEN` unless explicitly configured), SHALL allow `'DIRECT'` password reset only when `PASSWORD_RESET_MODE` is explicitly configured to `'DIRECT'` in development for an `ACTIVE` user (`user.status === 'ACTIVE'`), and SHALL preserve the `verificationCode` extension contract (deferring `MailApp` `EMAIL_OTP` delivery to a dedicated follow-up change).

#### Scenario: Unset PASSWORD_RESET_MODE fails closed

- **WHEN** `PASSWORD_RESET_MODE` is unset or `'DISABLED'` in production
- **THEN** `auth.resetPassword` rejects requests with `FORBIDDEN` rather than allowing unauthenticated password resets

#### Scenario: Registered user resets password in dev-phase direct mode

- **WHEN** a client submits `auth.resetPassword` with a registered `ACTIVE` email and a valid new password while `PASSWORD_RESET_MODE` is explicitly `'DIRECT'`
- **THEN** the backend replaces the user's salt and password hash, revokes all active sessions for that user, and returns `{ ok: true }`

#### Scenario: Reset password fails for unknown email

- **WHEN** a client submits `auth.resetPassword` in `'DIRECT'` mode with an unknown email or `DISABLED` account
- **THEN** the backend rejects the request with `NOT_FOUND` (or `UNAUTHORIZED`/`FORBIDDEN` for disabled accounts)
