# Configure the interactive public map

The public barber page uses **Maps JavaScript API**, a browser geocoder and one advanced shop marker. Visitors can pan and zoom. There is no iframe, Static Maps request, Places/autocomplete integration, or runtime SDK package. `@types/google.maps` supplies development types only.

**Hiding points of interest is a required Google Cloud style configuration, not a rule enforced by the component.** The code uses your map ID and disables POI clicks; that setting alone does not hide POIs. A missing key or map ID leaves the address and "Cómo llegar" link available without loading Maps. A configured map with a loading/geocoding failure shows a useful message beside the independent directions link.

## 1. Enable the two APIs

1. Sign in to [Google Cloud Console](https://console.cloud.google.com/), create/select a dedicated project for this product, and link a billing account.
2. In **APIs & Services → Library**, enable **Maps JavaScript API** and **Geocoding API**. Both must belong to the same project as the browser key.
3. Do not enable Places API for this feature. Google geocodes the saved address; incomplete or misspelled addresses can still fail. A [P0 follow-up](../odd/tasks/public-page-redesign.md#highest-priority-follow-up-p0) will collect city, province and country separately.

[Maps JavaScript setup](https://developers.google.com/maps/documentation/javascript/get-api-key) · [Browser geocoding requirements](https://developers.google.com/maps/documentation/javascript/geocoding)

## 2. Create and publish a style without POIs

1. Open **Google Maps Platform → Map Styles**, then create a new style using the default map as the starting point.
2. In the style editor's feature tree, turn **Points of interest** visibility off for the whole parent category, not just businesses. Remove any child-feature overrides that would make POIs visible again.
3. Turn **Transit** visibility off as well. Keep roads and street labels visible so the client can navigate.
4. Preview several zoom levels. Save the style, give it a clear name, and **publish** it. Saving an unpublished draft does not update the public map.
5. Open **Map Management / Map IDs**, create a map ID for **JavaScript** with **Vector** rendering, and associate the published style with it. The console also allows associating map IDs from the style's management page. Save the association.
6. Copy the real **map ID** (not the style ID). Do not use `DEMO_MAP_ID`: it does not carry your hidden-POI style. Style changes can take time to propagate; inspect the live map after publication.

The app intentionally does not mix inline `styles` with a map ID. The advanced marker needs a map ID; the associated cloud style owns POI/transit visibility. If a real but unstyled ID is supplied, the app cannot verify its style and POIs may appear.

[Create, publish and associate map styles](https://developers.google.com/maps/documentation/javascript/cloud-customization/map-styles) · [Feature hierarchy and overrides](https://developers.google.com/maps/documentation/javascript/cloud-customization/taxonomy) · [Advanced marker requirements](https://developers.google.com/maps/documentation/javascript/advanced-markers/migration)

## 3. Generate and restrict the browser key

1. In **APIs & Services → Credentials**, create an API key and edit it immediately.
2. Choose **Websites (HTTP referrers)** under application restrictions. Allow only origins you control: `http://localhost:3000/*` for development and `https://your-domain.example/*` for production. Add `127.0.0.1` or `www` only if actually used.
3. Under API restrictions, allow **Maps JavaScript API** and **Geocoding API only**. Save. Prefer separate development and production keys; do not allow localhost on the production key.
4. For previews, allow only your own required preview domains, never all `*.vercel.app` sites.

The key and map ID are browser-visible by design. Environment variables keep them out of Git; they do not make the key secret. Never put signing secrets in `NEXT_PUBLIC_` variables. Use restrictions plus quotas, not secrecy of the URL, to reduce abuse.

[Google API security guidance](https://developers.google.com/maps/api-security-best-practices)

## 4. Configure consumption limits and budget alerts first

**Maps budgets alert; they do not enforce a monetary spending cap.** Maps JavaScript map loads and geocoding are separate billable operations. Public page traffic, bots, reloads and new mounts can consume them. The shared loader avoids duplicate scripts; the component shares an in-flight geocode during StrictMode replay, not across independent visitors. It does not persist geocoded coordinates.

1. Open **Google Maps Platform → Quotas**, select the project and **Maps JavaScript API**. Review the actual adjustable quota dimensions exposed by your account; begin with a low per-minute map-load limit appropriate for your pilot traffic and confirm it is active.
2. Review **Geocoding API** separately and lower its adjustable request quotas as well. Set a daily limit only where the console actually exposes an adjustable daily quota. These quotas are project-wide, shared by all keys.
3. Do not reuse the previous **Static Maps → Unsigned requests per day** setting: it does not limit JavaScript maps or geocoding. Do not assume Maps JavaScript offers an adjustable daily cap just because Static Maps did.
4. Review the [current pricing table](https://developers.google.com/maps/billing-and-pricing/pricing) for Dynamic Maps and Geocoding, your plan and any shared free allowances. Estimate both operations, then leave a safety margin. A per-minute quota alone is not a monthly budget: even 10 requests/minute can allow 446,400 requests in a 31-day month if traffic is sustained.
5. In **Billing → Budgets & alerts → Create budget**, scope a monthly budget to this dedicated project and monitor all services. Pick an amount you accept, such as the local-currency equivalent of USD 5, and actual-spend alerts at 50%, 80% and 100%, plus a forecast alert if available.
6. Confirm recipients include an inbox you monitor. Review usage and billing after initial test loads. Reporting and configuration changes can lag; previously incurred charges remain payable.

Quotas limit request volume in their configured windows, not an exact currency amount. Low quotas can make maps unavailable; the address/directions remain usable. If the available quota windows do not give you an acceptable cost ceiling, leave the feature unconfigured rather than treating a budget email as protection.

[Maps JavaScript usage and billing](https://developers.google.com/maps/documentation/javascript/usage-and-billing) · [Geocoding usage and billing](https://developers.google.com/maps/documentation/geocoding/usage-and-billing) · [Maps cost controls](https://developers.google.com/maps/billing-and-pricing/manage-costs) · [Budget alerts](https://docs.cloud.google.com/billing/docs/how-to/budgets)

## 5. Set both public environment variables

```dotenv
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=your_restricted_browser_key
NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID=your_real_cloud_styled_javascript_map_id
```

- **Local:** add both to the repository-root ignored `.env`; the app's `with-env` command loads it. Restart `pnpm dev:local` or `pnpm dev:next`.
- **Vercel:** set both in the app project's **Settings → Environment Variables** for the intended environments, then redeploy. Use keys restricted to the corresponding production/preview origins.
- **Other hosting:** set both before building, then rebuild/redeploy. `NEXT_PUBLIC_` values are incorporated at build time; changing only runtime configuration is insufficient.
- **Disabled:** unset either variable (an empty map ID also disables rendering), then restart/rebuild. The page keeps the location and directions. Already-built or open pages may still use their previous values.

Never commit real keys or `.env`. The committed `.env.example` contains commented placeholders. No database migration or manual latitude/longitude is needed for this change.

## 6. Verify the complete setup

- [ ] Open `/{barber-slug}` with a complete saved address; pan and zoom work and the shop marker is in the correct place.
- [ ] POIs and transit icons are hidden at several zoom levels. If not, check the published style, map ID association and child overrides; `clickableIcons: false` is not a visibility setting.
- [ ] "Cómo llegar" still opens Google Maps independently of map loading.
- [ ] The key allows exactly Maps JavaScript and Geocoding, with correct website restrictions; the real map ID is associated with the published style.
- [ ] With either setting absent, no Maps script is requested and the address/link remain.
- [ ] Check loading/geocoding failure messaging without weakening key restrictions; inspect browser console and Google Cloud metrics for authentication or API-activation problems. The loader stops waiting after 15 seconds and does not retry automatically; reload after correcting configuration.
- [ ] Confirm both APIs' active quota settings and budget recipients before production traffic.

## Migration from Static Maps and emergency stop

The prior Static Maps key alone is insufficient: update its API restrictions to the two APIs above and add the cloud-styled map ID. The current code never requests `maps/api/staticmap`; the old static styling URL and unsigned quota no longer apply. No iframe fallback is used because it would reintroduce POIs.

If no other deployment needs Static Maps, disable that API separately. Do not revoke a shared key until you know which old deployments still use it. This change does not alter Google Cloud configuration or your existing ignored `.env` automatically.

To stop new usage urgently, disable Maps JavaScript API and Geocoding API in the project or revoke their dedicated key; then remove app settings and rebuild. Removing an environment variable alone does not stop already-served pages immediately. Changes can take time to propagate and do not erase previous charges.
