# Mobile bookstore home

Implemented for Expo SDK 57, using the supplied home screenshot as the visual reference and the existing Pine Book Publishing brand. The home route is `/shop`; the matching browse/search screen is `/shop/search`.

## Delivered

- Emerald illustrated header, Pine branding, time-sensitive greeting and authenticated first name, notification shortcut and profile shortcut.
- Search with debounced API requests on the Explore screen; category shortcuts, filter sheet, book format, region and USD/CAD selection.
- Cozy reading banner with six-second automatic transitions, manual selectors, pause/play control and reduced-motion support. The timer stops when navigating away or opening filters.
- API-backed catalog cards, current API display prices, author names, cover loading/error fallback and cursor pagination on Explore. Horizontal product and genre shelves.
- Fixed Home, Explore, Bag, Library and Profile navigation with native stack transitions; existing detail, cart, library and account routes retained.
- Pull-to-refresh, loading, empty-result and retry states. No database or authentication changes.

## Data sources and limits

`GET books`, `categories`, `home?channel=mobile`, `auth/me` and `notifications` use the existing mobile API transport. Protected requests run only with a session. Book cards use server display prices rather than computing currency conversions. Pricing refreshes every 30 seconds. Published CMS campaign/banner text takes priority; CMS destinations are restricted to supported in-app routes.

The inspected local database contains six development catalog fixtures and five categories. API integration does not turn these fixtures into a production catalog. No published home banners/campaigns or uploaded book covers were returned. Until content is published, the banner shows local editorial inspiration and covers use clearly illustrative title/author placeholders. The decorative header, banner and genre artwork are bundled assets; the current CMS API does not provide image fields for these slots.

The list endpoint does not include review aggregates or a popularity ranking. The “Trending Now” section explicitly describes its selection as the latest catalog. Cards do not invent ratings; they link to reader reviews when no rating data is supplied. Publishing real catalog records, original cover uploads and CMS content remains an operational content task.

## Verification

- Mobile TypeScript and ESLint checks.
- Browser tests against the running Laravel API for catalog/category records, detail navigation, search, real empty results and currency/category filtering.
- Isolated API-response tests for published banner content, autoplay/pause and service-failure UI; these test fixtures are not used by the application.
- Existing splash navigation/reduced-motion regression tests.
- Expo Android production JavaScript/assets export.

The supplied reference is a screenshot, without a Figma file/node or original individual artwork. Matching is visual rather than a verified pixel-exact Figma conversion. A signed native build and physical-device verification have not been performed. Live payments, payouts and POD integrations remain unchanged.
