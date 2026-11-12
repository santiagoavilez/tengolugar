# Configure the public map without billing surprises

The public barber page uses **Maps Static API**, not the JavaScript API or an SDK. Google returns an image with only the shop marker; POIs and transit features are hidden. "Cómo llegar" still opens Google Maps. No coordinates are requested from the barber: the saved address is used first, or the location name when no address exists. Use a complete address including city and country to avoid ambiguous results.

**Before enabling the map, configure both key restrictions and quotas. A Maps budget sends alerts; it does not stop spending.** Menu names may change; the official links below are the reference.

## 1. Create a dedicated Google Cloud project

1. Sign in to [Google Cloud Console](https://console.cloud.google.com/).
2. Open the project selector, choose **New project**, name it for this product, and select it.
3. Open **Billing** and link a billing account. Maps Static API needs billing enabled even when usage falls within a free allowance.
4. Open **APIs & Services → Library**, find **Maps Static API**, and enable it. This implementation needs neither Maps JavaScript API, Places API nor a separate Geocoding API.

A dedicated project makes usage, quotas and alerts easier to isolate. Review the [official API setup instructions](https://developers.google.com/maps/documentation/maps-static/get-api-key).

## 2. Generate and restrict the browser key

1. In **APIs & Services → Credentials**, select **Create credentials → API key**.
2. Edit the new key immediately. Under **Application restrictions**, select **Websites (HTTP referrers)**.
3. Add only origins you control. For example:
   - Development: `http://localhost:3000/*` (add `http://127.0.0.1:3000/*` only if used).
   - Production: `https://your-domain.example/*` (add the `www` origin only if used).
4. Under **API restrictions**, choose **Restrict key**, select **Maps Static API only**, and save.
5. Prefer separate development and production keys. Do not put localhost on the production key. If using Vercel previews, allow only your project's required preview domains, not `https://*.vercel.app/*`.

`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is visible in the image URL by design. Environment variables keep it out of Git, not out of the browser. Restrictions reduce abuse; they are not a substitute for quotas. No signing secret belongs in a public variable. See [Google's Static Web API security guidance](https://developers.google.com/maps/api-security-best-practices#protect-static-web-api-usage).

## 3. Limit requests before adding the key to the app

1. Open **Google Maps Platform → Quotas**, select the project and **Maps Static API**.
2. Expand **Unsigned requests** and edit **Unsigned requests per day**. This implementation generates unsigned image URLs, so **do not set this to zero** while the map is enabled.
3. Start conservatively, for example **100 requests/day** for a small pilot, and save. Confirm the effective limit in the console; a pending adjustment is not an active limit.
4. If an overall daily request quota is available, cap that too. Review per-minute limits as a secondary burst protection; they are not a monthly spending limit.
5. Keep unused APIs disabled. Quotas are project-wide, shared by all keys and environments in that project. A separate key does not create a separate quota.

Google documents the exact [unsigned daily quota control](https://developers.google.com/maps/documentation/maps-static/digital-signature#limit-unsigned-requests). Lowering it limits successful image loads; once exhausted, images fail until the quota resets (daily quotas reset at midnight Pacific time). The page's address and directions remain independent of Google image availability.

### Choose a daily limit from your budget

Check the **Static Maps** SKU in the [current pricing table](https://developers.google.com/maps/billing-and-pricing/pricing) and your billing account's applicable plan. Do not assume an old credit or free allowance still applies.

For a first-tier estimate, let `F` be your available monthly free loads, `P` the applicable price per 1,000 loads and `B` your monthly budget in the same currency:

```text
monthly load allowance ≈ F + (B / P) × 1000
daily quota ≤ floor(monthly load allowance / 31)
```

Use a safety margin below that result. For a free-allowance-only target, start below `floor(F / 31)`. Example: 100/day permits at most roughly 3,100 unsigned requests over 31 days; check that against your actual allowance and rates, not an assumed zero-dollar bill. Tiered pricing, taxes, currency conversion, other APIs and other projects require separate accounting. Requests are not unique visitors: reloads, bots and multiple devices can consume more loads.

Quotas control request volume, not an exact currency amount. They do not erase already incurred charges. Billing reporting can lag, so do not wait for an email before acting. See [Maps cost controls](https://developers.google.com/maps/billing-and-pricing/manage-costs) and [Static API usage and billing](https://developers.google.com/maps/documentation/maps-static/usage-and-billing).

## 4. Create monthly budget alerts

1. Open **Billing → Budgets & alerts → Create budget** with billing permissions.
2. Scope it to this project. For a dedicated Maps project, monitor **all services** so unexpected non-Maps usage is visible too.
3. Select a monthly period and a small fixed amount you accept, for example the equivalent of USD 5 in your billing currency. This is an alert target, not a purchase or spending cap.
4. Configure actual-spend thresholds at **50%, 80%, and 100%**, plus a forecast alert when available.
5. Enable notifications to billing administrators and confirm that an inbox you monitor receives them. Save and review the budget.

**Maps budget alerts do not automatically disable the API when the amount is reached.** Keep the request quotas from step 3. See [Google Cloud budget alerts](https://docs.cloud.google.com/billing/docs/how-to/budgets).

## 5. Set the environment variable

There is one variable for this feature:

```dotenv
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=your_restricted_browser_key
```

- **Local:** add it to the repository-root `.env` (not `.env.example`). The Next app's `with-env` command loads that file. Restart `pnpm dev:local` or `pnpm dev:next`.
- **Vercel:** open the app project's **Settings → Environment Variables**, add the variable for the intended environments, then redeploy. Use the production key for Production and a development/preview key for approved previews.
- **Other hosting:** set the variable in the deployment environment **before building** the Next app, then rebuild/redeploy. `NEXT_PUBLIC_` values are incorporated at build time; changing a runtime variable alone is insufficient.
- **Disabled:** remove/unset the variable rather than setting it to an empty string. The app then renders just the address and directions and sends no map-image request. Existing already-built deployments retain their old public value until rebuilt.

Never commit `.env`, real keys or Google signing secrets. The committed `.env.example` contains a commented placeholder. No database migration or SDK installation is needed.

## 6. Verify before production

- [ ] Open `/{barber-slug}` with a complete saved address: one marker, no POIs/transit icons, and a working "Cómo llegar" link.
- [ ] In browser Network, confirm the map request goes directly to `maps.googleapis.com/maps/api/staticmap`, not `/_next/image`. The unoptimized image keeps the full image/attribution visible without cropping.
- [ ] Confirm the request sends your site's origin as `Referer`; the image sets `strict-origin-when-cross-origin`. Website restrictions must match the origin, not a barber URL path. Do not weaken restrictions to debug a missing referrer.
- [ ] Check the key has both website and Maps Static API-only restrictions, and the low daily quota is active.
- [ ] Check Google Cloud usage after a small number of test loads and verify the budget's recipients.
- [ ] Remove the variable and restart/rebuild: the map disappears, but the address and directions remain.

A 403, warning image or missing map usually means billing/API activation, key restrictions, quota, or an ambiguous address needs attention. Inspect the image response in Network and the Maps console. Opening its URL in a new tab may fail because the allowed referrer is absent; test through the app instead. The app does not retry failed images or fall back to another billable API.

## Emergency stop and current limits

To stop new image usage, disable **Maps Static API** in this project's API dashboard, or revoke the dedicated key (this breaks all deployments using it). Remove the app variable and rebuild as well. Disabling the variable alone is not an immediate API kill switch for already-served pages. Previously incurred charges remain due; configuration propagation and reporting are not instantaneous.

The image has no pan/zoom. This minimal integration does not sign URLs: Google recommends server-side digital signatures for stronger protection, and unsigned requests have separate limits. Keep the unsigned quota low; add server-side signing before needing signed-only or higher-volume usage. Never expose a URL-signing secret in `NEXT_PUBLIC_` configuration. See the [signature guide](https://developers.google.com/maps/documentation/maps-static/digital-signature).
