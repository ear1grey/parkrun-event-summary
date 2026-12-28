# Releasing & Publishing to Chrome Web Store and Mozilla Add-ons

Releases are automated by [`.github/workflows/release.yml`](../.github/workflows/release.yml).

Whenever a semver tag (`v*`, e.g. `v2.3.0`) is pushed to GitHub, the workflow:

1. Verifies `manifest.json` and `package.json` versions match the tag.
2. Runs `npm run lint`, `npm test`, and `npm run build` (`pes.zip` and `pes.xpi`).
3. Creates a GitHub Release with `pes.zip` and `pes.xpi` attached.
4. Uploads and publishes `pes.zip` to the **Chrome Web Store** (extension ID `nfdbgfodockojbhmenjohphggbokgmaf`).
5. Signs and submits the **listed** add-on (`parkrun-event-summary@boakes.org`) to **Mozilla Add-ons (AMO)**.

If store secrets are not yet configured, the store jobs log a setup reminder and skip cleanly without failing the GitHub Release.

---

## One-time GitHub Secrets Setup

### 1. Mozilla Add-ons (AMO)

1. Sign in at <https://addons.mozilla.org/en-US/developers/addon/api/key/> and generate API credentials.
2. Save the **JWT issuer** and **JWT secret** as repository secrets:

```bash
gh secret set AMO_JWT_ISSUER -R ear1grey/parkrun-event-summary
gh secret set AMO_JWT_SECRET -R ear1grey/parkrun-event-summary
```

### 2. Chrome Web Store

1. In [Google Cloud Console](https://console.cloud.google.com/), enable the **Chrome Web Store API**, configure the OAuth consent screen, and create a **Desktop app** OAuth client (`client_id` and `client_secret`).
2. Generate an OAuth `refresh_token` for the Chrome Web Store scope (e.g. via `npx chrome-webstore-upload-cli` locally or Google OAuth Playground).
3. Find your **Publisher ID** in the Chrome Web Store Developer Dashboard URL / Account settings (optional if your token already scopes it).
4. Save the secrets to GitHub:

```bash
gh secret set CHROME_CLIENT_ID -R ear1grey/parkrun-event-summary
gh secret set CHROME_CLIENT_SECRET -R ear1grey/parkrun-event-summary
gh secret set CHROME_REFRESH_TOKEN -R ear1grey/parkrun-event-summary
gh secret set CHROME_PUBLISHER_ID -R ear1grey/parkrun-event-summary
```

### 3. Trigger store uploads for the current release

Once secrets are added, trigger the release workflow for `v2.3.0` (or any latest commit/tag) without waiting for the next version:

```bash
gh workflow run release.yml -R ear1grey/parkrun-event-summary --ref v2.3.0
```

---

## Normal Release Flow

```bash
# 1. Bump version in manifest.json, package.json, and package-lock.json
# 2. Rebuild pes.zip & pes.xpi and verify everything
npm test && npm run lint && npm run build

# 3. Commit, tag, and push
git add ...
git commit -m "v2.3.0: ..."
git tag -a v2.3.0 -m "v2.3.0: ..."
git push origin main v2.3.0
```

## Manual Fallback URLs

- **Chrome Web Store Developer Dashboard:** upload `pes.zip` at <https://chrome.google.com/webstore/devconsole>
- **Mozilla Add-ons Developer Hub:** upload `pes.xpi` at <https://addons.mozilla.org/en-US/developers/addon/parkrun-event-summary/versions/submit/>
