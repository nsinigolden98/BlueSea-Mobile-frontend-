# BlueSea Mobile — Frontend Production Fix Patch

This archive contains **only the 20 frontend files changed** for the approved BlueSea fixes. It does not contain the full project, backend code, environment files, credentials, or dependencies.

## Apply the patch

1. Make a backup of the current frontend project.
2. Extract this ZIP into the existing frontend project root.
3. Allow the matching `src/...` files to be replaced, preserving the folder structure.
4. Do not delete or replace any other project files.
5. Install the project's dependencies in your development environment, then run the TypeScript check and your normal platform build.

## What changed

- Splash screen: viewport-safe layout, scrollable content when needed, branded liquid animation, 60-second minimum display, bounded dashboard preload, and safe auth routing.
- Dashboard preload: transactions, reward balance, and unread notification count are warmed before the dashboard is shown; the dashboard refresh also refreshes wallet/auth data and updates the displayed summaries.
- Dashboard layout: one controlled scroll area, safe-area-aware header, and bottom navigation spacing without fixed-header overlap.
- Pull-to-refresh: page callbacks and active queries refresh without forcibly remounting the active route; cancelled gestures do not trigger refresh; dashboard data is actually refreshed.
- Payments: explicit “Pay with PIN” / “Pay with fingerprint” selection where the backend contract supports biometric payment; no automatic biometric prompt; single-flight prompt and transaction guards; cancellation returns to PIN; requests send one confirmation credential, not both; ambiguous group-payment outcomes pause retry and direct the user to transaction history.
- Profile: immediate skeleton placeholders instead of a blocking first-load spinner.
- Settings: Download App is shown on web and hidden in the native app; safe-area layout is aligned.
- Visual consistency: shared BlueSea palette tokens and matching auth/loader surfaces.
- Existing biometric login/session code was not changed.

## Validation notes

- All modified TypeScript/TSX files passed a syntax parse and import-path audit.
- The modified files passed a targeted strict TypeScript check using lightweight declarations for dependencies that were unavailable in this environment. The check also enabled unused-local and unused-parameter diagnostics.
- Payment confirmation fields were checked against the supplied OpenAPI document: the relevant payment schemas accept `transaction_pin` and `biometric_token` as alternative confirmation fields.
- The full project `tsc -b` could not be completed in this environment. `npm ci` timed out, and the available global TypeScript installation reported missing `vite/client` and Node type definitions. Therefore this archive is not represented as having passed the full project compiler or an Android device runtime test.
