# Security Policy

## Reporting a Vulnerability

Please do **not** open public GitHub issues for security vulnerabilities, leaked credentials, or authorization bypasses. Report them privately to the repository maintainers / security owners listed in `.github/CODEOWNERS`.

## Credential & Environment Hygiene

- Never commit Google Apps Script IDs, Spreadsheet IDs, `.clasp.json`, `.clasprc.json`, or `.env*` files.
- Production deployments MUST keep `PASSWORD_RESET_MODE` set to `DISABLED` (fail-closed default) unless a verified out-of-band OTP mechanism is configured.
- All user-controlled text persisted to Google Sheets must pass through plain-text formatting (`@`) and formula-injection escaping.
