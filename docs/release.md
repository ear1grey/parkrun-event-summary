# Releasing & Publishing to Chrome Web Store and Mozilla Add-ons

Releases are automated by [`.github/workflows/release.yml`](../.github/workflows/release.yml).

Whenever a semver tag (`v*`, e.g. `v2.3.0`) is pushed to GitHub, the workflow:

1. Verifies `manifest.json` and `package.json` versions match the tag.
2. Runs `npm run lint`, `npm test`, and `npm run build` (`pes.zip` and `pes.xpi`).
3. Creates a GitHub Release with `pes.zip` and `pes.xpi` attached.
4. Uploads and publishes `pes.zip` to the **Chrome Web Store** (`nfdbgfodockojbhmenjohphggbokgmaf`).
5. Signs and submits the **listed** add-on (`parkrun-event-summary@boakes.org`) to **Mozilla Add-ons (AMO)**.

If store secrets are not yet configured on a fork, the store jobs log a setup reminder and skip cleanly without failing the GitHub Release.

---

## Configured Infrastructure & Public IDs

- **GitHub repository:** `ear1grey/parkrun-event-summary`
  Always pass `-R ear1grey/parkrun-event-summary` to `gh` commands — local checkouts often have multiple remotes, which causes `gh` to prompt interactively if `-R` is omitted.
- **GitHub Actions secrets (already configured and verified on `v2.3.0`):**
  - `AMO_JWT_ISSUER`
  - `AMO_JWT_SECRET`
  - `CHROME_CLIENT_ID`
  - `CHROME_CLIENT_SECRET`
  - `CHROME_REFRESH_TOKEN`
  - `CHROME_PUBLISHER_ID`
- **Chrome Web Store:**
  - Extension ID: `nfdbgfodockojbhmenjohphggbokgmaf`
  - Publisher ID: `6e19de7a-98fe-49cd-8ded-ecc98d7baf73`
  - Google Cloud project: `parkrun-event-summary` (Chrome Web Store API enabled)
  - Google Auth Platform app: `parkrun Event Summary` — **must remain `In production`** (Testing mode expires refresh tokens after 7 days)
  - OAuth 2.0 Web client: `parkrun-event-summary-ci` (redirect URI `https://developers.google.com/oauthplayground`, scope `https://www.googleapis.com/auth/chromewebstore`)
  - CLI note: `.github/workflows/release.yml` uses `chrome-webstore-upload-cli` v4+, where omitting a subcommand uploads and publishes in one step (`--auto-publish` was removed in v4).
- **Mozilla Add-ons (AMO):**
  - Add-on ID: `parkrun-event-summary@boakes.org`
  - API keys page: <https://addons.mozilla.org/en-US/developers/addon/api/key/>
  - CLI note: `.github/workflows/release.yml` stages `manifest.json` + `src/` into `dist-amo/` (excluding `*.DS_Store` and `*.test.js`) and runs `web-ext sign --channel=listed --approval-timeout=0`.

---

## Standard Release Procedure

1. Bump `"version"` in `manifest.json`, `package.json`, and `package-lock.json` (both the top-level `"version"` and `packages[""].version`).
   Never raise `LAST_WITH_BENTO_ONLY = '2.2.0'` in `src/background.js`.
2. Verify tests, lint, and package archives locally:
   ```bash
   npm test && npm run lint && npm run build
   ```
3. Stage release files explicitly (never commit untracked `.claude/`), commit, create an annotated tag `vX.Y.Z`, and push:
   ```bash
   git add ...
   git commit -m "vX.Y.Z: <summary>"
   git tag -a vX.Y.Z -m "vX.Y.Z: <summary>"
   git push origin main vX.Y.Z
   ```
4. Monitor the workflow:
   ```bash
   gh run list -R ear1grey/parkrun-event-summary --limit 5
   gh run watch <run-id> -R ear1grey/parkrun-event-summary --exit-status
   ```

---

## Troubleshooting & Credential Rotation

### Re-running only a failed store job
If one store job fails after the other already succeeded, re-run **only** the failed job so you do not re-submit a version that is already `Pending review` on the other store:

```bash
gh run rerun <run-id> --failed -R ear1grey/parkrun-event-summary
gh run watch <run-id> -R ear1grey/parkrun-event-summary --exit-status
```

### Mozilla AMO `Unauthorized: Error decoding signature.`
Usually caused by trailing whitespace/newlines in `AMO_JWT_ISSUER` or `AMO_JWT_SECRET`, or an older/revoked key. Because AMO masks the JWT secret after creation, revoke and regenerate the credentials at <https://addons.mozilla.org/en-US/developers/addon/api/key/>, trim whitespace, and update both secrets:

```bash
gh secret set AMO_JWT_ISSUER -R ear1grey/parkrun-event-summary
gh secret set AMO_JWT_SECRET -R ear1grey/parkrun-event-summary
```

### Chrome Web Store OAuth token rotation
1. Confirm `parkrun Event Summary` in Google Cloud Console (**Google Auth Platform → Audience**) is **In production** (Branding uses `https://github.com/ear1grey/parkrun-event-summary`, `#privacy-policy`, and authorised domain `github.com`).
2. Open <https://developers.google.com/oauthplayground/>, click the gear icon, check **Use your own OAuth credentials**, and enter `CHROME_CLIENT_ID` and `CHROME_CLIENT_SECRET`.
3. Authorize scope `https://www.googleapis.com/auth/chromewebstore` (click **Advanced → Go to parkrun Event Summary (unsafe)** if prompted), then click **Exchange authorization code for tokens**.
4. Verify `refresh_token_expires_in` is absent from the JSON response and save the new token:
   ```bash
   gh secret set CHROME_REFRESH_TOKEN -R ear1grey/parkrun-event-summary
   ```

### Triggering a release workflow manually
```bash
gh workflow run release.yml -R ear1grey/parkrun-event-summary --ref vX.Y.Z
```

---

## Manual Fallback URLs

- **Chrome Web Store Developer Dashboard:** upload `pes.zip` at <https://chrome.google.com/webstore/devconsole>
- **Mozilla Add-ons Developer Hub:** upload `pes.xpi` at <https://addons.mozilla.org/en-US/developers/addon/parkrun-event-summary/versions/submit/>
