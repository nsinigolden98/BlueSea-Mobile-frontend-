# BlueSea Mobile — focused frontend fixes (batch 1)

This ZIP contains replacement files only. Copy the included `src/` files and `index.html`
into the root of the existing BlueSea Mobile frontend repository, preserving the folder
structure. Do not delete or replace unrelated project files.

## Changes in this batch

- Payment fingerprint flow: added an in-flight guard in the PIN modal so a second
  frontend invocation cannot open another native biometric prompt while the first is active.
  The payment token continues to be read only from the biometric-protected native vault.
- Fingerprint login: changed the flow to use the documented
  `POST /accounts/biometric/login/` contract (`email` + `biometric_token`) rather than
  treating a saved refresh token as the biometric credential. The device token is stored
  separately in the native Keychain/Keystore and read after one local biometric prompt.
- Settings: enabling biometric login now securely copies the already-enrolled server
  device token into the dedicated login vault; disabling/removing biometrics clears it.
  The login-enabled switch remains a device-local preference because the supplied API
  schema does not define a backend field for that switch.
- Remembered sign-in screen: caches only the last account's email, display name and
  profile-image URL for the welcome-back presentation. It does not cache passwords,
  JWTs, PINs or biometric tokens. The logo remains the fallback when there is no image.
- OTP: the remaining web-view OTP call now sends a string; app email-verification
  screens require an explicit successful API state instead of treating an error body
  without `state:false` as success.
- Preferred workspace: reads `preference.workspace` from the documented profile
  response, PATCHes `workspace` to `/user_preference/user/`, verifies failure responses,
  and only updates the local cache after a successful save. The selection page now shows
  save errors rather than silently failing.
- Screen layout/theme: added `viewport-fit=cover`, safe-area-aware root sizing, and a
  light/dark browser theme-color update.

## Important API-contract notes

- The supplied OpenAPI defines `BiometricLoginBody` as requiring `email` and
  `biometric_token`; the fingerprint itself is never sent to the backend.
- The supplied OpenAPI defines email OTP fields as strings.
- The supplied OpenAPI defines `workspace` in `UpdatePreferenceBody` and
  `preference.workspace` in `CurrentUserResponse` / `PreferencePublic`.
- The supplied OpenAPI does **not** define a server-side `biometric_login_enabled`
  profile field. The backend validates the device token at login; the user's choice to
  show/enable fingerprint login is stored on that device.

## Validation and remaining native Android work

All changed TypeScript/TSX files passed TypeScript syntax transpilation. A complete
`npm run build` / strict typecheck was not completed: dependency installation (`npm ci`)
timed out in this environment, so no claim is made that the full project build passed.

The supplied frontend ZIP does not contain the Android native project (`android/`).
The screenshot's Android system status/navigation bar colors are controlled by native
Android window/status-bar configuration (or the Capacitor StatusBar plugin), not solely
by React CSS. This batch prepares viewport safe areas and updates the browser theme color,
but the native status-bar color itself still needs the Android project/plugin configuration
to be completed and tested in the Android build.
