# Security assessment

NIGHTSHIFT: PORT MERIDIAN is a **static, client-side, single-player browser game**.
There is no backend, no database, no user accounts, no payments, no analytics and no
server-side game logic. The production deployment is a set of static files served by Vercel.

## 1. What is deployed

- Vite static build: `index.html` + one JS bundle (`/static/index-*.js`), one Three.js chunk, one CSS file, self-hosted font files and the same-origin pre-paint theme script `/theme-boot.js`.
- Runtime data and assets: `/assets/cars/*.glb` (48), `/assets/cars/manifest.json`, `/assets/city/*.glb` (19), `/assets/city/manifest.json`, `/favicon.svg`, `/social-preview.png`, `/robots.txt`, `/sitemap.xml`.
- No environment variables are required by the deployed app. No secrets are baked into the bundle.
- The only persistent state is browser `localStorage`: the career save (`nightshift.save.v3`, plus one backup `nightshift.save.v3.backup`), settings (`nightshift.settings.v1`) and the interface theme preference (`nightshift.theme.v1`).

## 2. Threat model and controls

| Surface | Assessment | Control |
|---|---|---|
| Cross-site scripting (XSS) | The only user-controlled string is the driver name, plus save data read from localStorage. | Every template interpolation goes through `esc()` in `src/ui/screens.ts` / `src/ui/format.ts`. `innerHTML` is only assigned from those escaped templates. The 3D banner text is drawn on a canvas, not injected as HTML. No `eval`, `new Function` or `document.write`. |
| Tampered save data | A player can edit their own localStorage. | `validateSave()` checks the full v3 schema before a save is accepted; `migrateSave()` normalises legacy v1/v2 saves, clamps values and drops unknown car ids and upgrade levels above 3; a corrupt primary falls back to the previous valid backup and otherwise starts clean. This protects game stability, not security: there is nothing to cheat on a single-player offline game. |
| Prototype pollution via save JSON | Save JSON is parsed and copied field by field into a fresh object built by `createNewCareer` / explicit mapping. | Unknown keys are not copied. Upgrade categories are looked up from a fixed `UPGRADE_BY_ID` table. |
| Third-party / supply chain | 4 production packages (`three`, three Fontsource packages), 110 packages including dev tooling. | `bun audit --production` and `bun audit`: 0 vulnerabilities found (checked 4 and 110 packages respectively, 26 Dec 2026), and both audits run in CI. Dependencies are pinned in `bun.lock`. No CDN scripts or remote fonts: everything is self-hosted. |
| External data exfiltration | None expected. | Production verification asserts zero requests to any origin other than the deployment itself. No outbound `fetch`, WebSocket, beacon or analytics code exists in `src/`. |
| Clickjacking | Public demo could be embedded. | `X-Frame-Options: DENY` and CSP `frame-ancestors 'none'`. |
| Content injection | Only static files we control. | Strict CSP from `vercel.json`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`. |
| Transport | Vercel HTTPS. | `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `upgrade-insecure-requests`. |
| MIME sniffing / referrer / permissions | Browser defaults are permissive. | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, `Cross-Origin-Opener-Policy: same-origin`. |
| Cache poisoning | Hashed bundles are immutable; GLBs are revalidated. | `/static/*`: `public, max-age=31536000, immutable`. `/assets/*`: `public, max-age=3600, stale-while-revalidate=86400`. Missing `/static/*` or `/assets/*` paths return 404 explicitly. |
| WebGL / GPU crash | A device without WebGL2 cannot run the game. | `src/main.ts` probes `getContext("webgl2")` before constructing the renderer and shows a readable boot error instead of a blank page. Asset load failures fall back to procedural geometry. |
| Audio autoplay | Browsers block audio before a gesture. | `GameAudio` creates its `AudioContext` only inside `unlock()` on the first click or key press, and all audio methods are safe no-ops before that or when Web Audio is unavailable. |
| Privacy | No accounts, no email, no telemetry upload, no cookies. | Driver name and progress stay in the browser's localStorage. Clearing site data or the "Erase career & restart" button removes them. |

## 3. Secrets and repository hygiene

- No `.env` file, API key, token or password is committed. `.gitignore` excludes `.env*`, `.vercel`, `node_modules`, build output, logs and temporary files.
- Commit metadata uses the public `devtechedge` identity only.
- The game bundle contains no secrets because it needs none.
- `bun.lock` is committed for reproducible installs.

## 4. Known limitations

- Save integrity is client-side only and intentionally not tamper-proof.
- `style-src` allows `'unsafe-inline'` because the UI sets a handful of inline `style` attributes (stat bar widths, dynamic display toggles). No user input reaches a style attribute.
- The browser's WebGL driver and GPU are outside the application's security boundary.
- No Content-Security-Policy report endpoint is configured (there is no server to receive reports).

## 5. Reporting

Please open a private GitHub security advisory on
[devtechedge/nightshift-port-meridian](https://github.com/devtechedge/nightshift-port-meridian/security/advisories)
rather than a public issue.
