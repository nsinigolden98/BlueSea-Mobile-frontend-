# BlueSea Mobile — Splash and Authentication Fixes

This is a focused frontend patch for the splash-screen delay and the login/session handling problems. It contains only the files changed for these two areas, plus a verification script. Apply it to the same BlueSea frontend version used to create the supplied production-fixes archive.

## Files included

- `src/components/ui-custom/SplashScreen.tsx`
- `src/context/AuthContext.tsx`
- `src/lib/session.ts`
- `src/types/index.ts`
- `scripts/verify-auth-splash-fixes.sh`

## What changed

### Splash and startup

- Removed the forced 60-second splash minimum.
- Removed dashboard transaction/reward/notification preloading from the navigation-critical splash path. Dashboard data can load after the dashboard opens.
- Kept the branded logo/animation and a short 350 ms minimum brand display.
- Kept authentication verification as the routing gate: a verified session opens `/dashboard`; otherwise the app opens its appropriate sign-in route.
- Changed authenticated startup so a successful profile/balance verification is not held open while the secondary refresh-token request runs. That refresh now runs in the background for native WebSocket authentication.

A normal successful startup should therefore take the time required for the session/profile verification plus a short transition, rather than an imposed 60 seconds. A slow or unavailable backend can still take longer; the splash has a 12-second authentication wait ceiling and does not treat an unverified session as authenticated.

### Login and CSRF request handling

The existing CSRF contract is deliberately preserved:

- Cookie lookup remains `csrf_token`.
- Header remains `X-CSRFToken`.
- Unsafe login requests continue to use `withCredentials: true`.
- Password and fingerprint login continue to use the same shared `postRequest()` transport.
- Login requests omit a stale in-memory Bearer header without omitting the CSRF header.

Additional session fixes:

- Password and fingerprint login no longer erase the existing in-memory access/refresh credentials before the server has accepted the new login. A rejected login therefore cannot destroy the existing refresh credential just because the request failed.
- Fingerprint login is now treated as an authentication endpoint and will not trigger a refresh attempt after a 401 response.
- A 403 CSRF rejection or another non-401 refresh failure no longer clears the in-memory session credentials. A 401 refresh response still clears them.
- Failed refresh attempts use a shorter retry back-off than successful rotations, allowing recovery sooner after the app returns to the foreground.

**Important boundary:** this patch preserves the frontend's established CSRF cookie/header method; it does not invent a new CSRF cookie name or disable CSRF. If the server still returns 403 while the request visibly contains the expected `X-CSRFToken`, the remaining cause must be determined from the backend's CSRF validation response and the actual cookie/header values seen by the server. The supplied OpenAPI document does not define that CSRF contract.

## Apply

1. Back up the current BlueSea frontend project.
2. Extract this ZIP into the existing project root and allow the four `src/...` files to be replaced.
3. Keep the `scripts/` folder and this README.
4. Do not replace the rest of the project or its environment files.

## Verification script

From the frontend project root, run:

```bash
bash scripts/verify-auth-splash-fixes.sh
```

This runs `npm ci`, `npm run build` (the project's `tsc -b` plus Vite production build), and `npm run lint`.

After those pass, run Android synchronization with:

```bash
bash scripts/verify-auth-splash-fixes.sh --android
```

That repeats the checks and then runs `npx cap sync android`.

## Device smoke-test checklist

1. Force-stop the app, open it, and confirm a valid session reaches the dashboard without waiting for dashboard summaries to finish loading.
2. Sign out, then test password login with valid credentials.
3. Test fingerprint login with the previously enabled biometric credential.
4. Put the app in the background long enough for the access token to expire, return to the app, and use a protected API action.
5. Repeat the foreground test with fingerprint login and confirm a failed attempt does not require force-closing the app before another attempt.
6. In the network inspector/backend logs, verify the login POST has credentials enabled and, when the `csrf_token` cookie is available to the WebView, has `X-CSRFToken` with the matching value.
7. Confirm a genuine invalid/expired refresh session still leads to sign-in rather than leaving the user authenticated with an invalid credential.

## Validation performed while preparing this patch

- TypeScript transpile/syntax checks passed for all four modified TypeScript/TSX files.
- Focused runtime checks passed for the CSRF header, Bearer omission on login, fingerprint 401 handling, and preservation of credentials after a 403 refresh rejection.
- A full project `npm run build` and ESLint run could not be completed in the preparation environment because `npm ci` timed out and the dependency installation remained incomplete. Do not treat this patch as having passed the full project type-check/build until the verification script completes successfully in the project environment.
