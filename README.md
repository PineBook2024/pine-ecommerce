# Book Marketplace

Laravel 13 / PostgreSQL API, Next.js 16 storefront and publishing studio, Expo SDK 57 customer/seller application. The original repository contained empty folders. Implementation follows the supplied master specification; the user authorized all stages and explicitly deferred provider/business configuration until the end.

This is a **development implementation**, not a signed-off production launch. The enabled purchase flow is a clearly labelled local/test sandbox. Real payments, transfers and POD callbacks remain disabled. See [delivery status](docs/qa/delivery-status.md) for acceptance evidence and remaining work.

## Start locally

Requirements: Node **22.13+** (verified with 22.23.3), pnpm 10.28.2, PHP **8.4**, Composer 2 and PostgreSQL. Linux is required for Horizon; Windows can use `queue:work`. Expo's SDK/runtime compatibility is documented [here](https://docs.expo.dev/versions/v57.0.0/).

```sh
corepack enable
pnpm install --frozen-lockfile
```

Copy `infrastructure/local/.env.example` to `.env` in that directory and supply development-only passwords/keys, then optionally start the service stack:

```sh
docker compose --env-file infrastructure/local/.env -f infrastructure/local/compose.yaml up -d
```

Docker is optional when using existing local services. Service ports bind to loopback. Create the `books-private` object-store bucket with public access disabled if selecting the S3 disk. ClamAV needs time to download its signatures. Compose and container deployment have **not** been executed in this environment.

```sh
cd backend/api
composer install
cp .env.example .env
# Set your database connection in .env first.
php artisan key:generate
php artisan migrate
php artisan db:seed --class=RoleSeeder
php artisan serve --host=127.0.0.1 --port=8000
```

On Windows without `pcntl`/`posix`, install Composer dependencies using `--ignore-platform-req=ext-pcntl --ignore-platform-req=ext-posix`. These exceptions are for local tooling; production uses the Linux image and the required extensions.

Copy each web application's `.env.example` to `.env.local`. In separate terminals, from the repository root:

```sh
pnpm dev:storefront    # http://localhost:3000
pnpm dev:dashboard     # http://localhost:3001
pnpm dev:mobile
```

Run background work in another terminal:

```sh
cd backend/api
php artisan queue:work --tries=5 --timeout=120
```

Queue retry-after is 180 seconds in the sample environment, longer than the worker timeout. Use Redis/Horizon on Linux when configured. Failed jobs stay inspectable using `php artisan queue:failed`; retry only after resolving the underlying failure.

## Development accounts and checkout

For a disposable local database, set a unique `DEMO_PASSWORD` of at least 12 characters and run:

```sh
php artisan db:seed --class=DemoSeeder
```

Accounts: `reader@example.test`, `author-one@example.test`, `author-two@example.test`, `admin@example.test`. All use the password you supplied. The admin must enroll an authenticator at `/security`, then sign in again with its code. No production administrator or shared production password is seeded.

Demo books and documents are explicitly synthetic fixtures. They do not represent commercial rights. DemoSeeder is blocked outside local/testing environments.

To exercise sandbox orders, set `MARKETPLACE_SANDBOX_CHECKOUT=true` **and** `APP_ENV=local`. The customer flow is catalog → book → bag → review totals → create sandbox checkout → confirm sandbox order → orders/library. The backend ignores client totals, snapshots prices, allocates seller items and posts a balanced immutable ledger. Nothing is charged. Native digital purchasing stays disabled even if a native token submits `channel=web`.

Mail uses the log driver until verified email credentials are configured. Keep logs private: verification/reset links grant account capabilities. Private uploads remain quarantined when scanning is unavailable; only clean masters can be published/downloaded. No public storage symlink is needed.

## Android development build

Copy `apps/mobile/.env.example` to `.env.local`; set `EXPO_PUBLIC_API_URL` to a URL reachable from the phone. Set the backend `APP_URL` to the same reachable origin so signed download URLs are valid. Never put secrets in `EXPO_PUBLIC_*` or `NEXT_PUBLIC_*` variables.

```sh
adb devices
adb reverse tcp:8000 tcp:8000
pnpm --filter @books/mobile android
```

With USB reverse, use `http://127.0.0.1:8000/api/v1`. For an emulator, use `10.0.2.2` consistently in both URLs; for a physical phone over LAN, use the workstation LAN address and explicitly bind the API to that interface. Android SDK/JDK and a visible authorized USB device are required. Expo Go is an early preview option; SecureStore/file-sharing/native changes require a development build. EAS profiles are provided; signing/project ownership remains unconfigured. Current application identifiers are provisional.

Android bundle export has been verified. No Android device/emulator or iOS build has been tested.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm format:check
pnpm contract:generate
pnpm contract:check
pnpm build
pnpm --filter @books/mobile run export
cd backend/api
php artisan test --compact
vendor/bin/pint --test
composer audit
```

Run tests against PostgreSQL to exercise deferred balance checks, sealed accounting and immutable snapshots; the SQLite suite deliberately skips PostgreSQL trigger tests. Use a dedicated test database. Tests may rebuild that database.

Browser acceptance requires both web servers, the API and DemoSeeder data. Supply `TEST_PASSWORD`, then run `pnpm exec playwright install chromium` and `pnpm test:e2e`. Tests cover responsive search, customer order/download, seller drafts, synchronized prices, role isolation, BFF origin checks and admin MFA/CMS. Browser tests create development orders/drafts/pages. Never point them at production.

`pnpm audit --prod --audit-level high` currently reports unresolved Expo build-tool dependencies; [security findings](docs/qa/security-findings.md) are an open release gate. CI intentionally reports that gate rather than suppressing it.

## Repository map

- `apps/storefront`: public catalog/SEO, checkout, account/library, support.
- `apps/dashboard`: server-authorized seller and privileged admin portals.
- `apps/mobile/src/app`: the **only** Expo Router root, explicit `/shop`, `/seller`, `/account` paths.
- `backend/api/app/Modules`: identity, catalog, editions, checkout, accounting and digital delivery services/models. HTTP controllers coordinate application operations; existing `App\\` Composer autoload covers these namespaces.
- `packages/api-contract/openapi.json`: versioned contract source; generated TypeScript lives beside it.
- `packages/api-client`, `validation`, `design-tokens`: shared SDK, client utilities and platform-neutral tokens.
- `infrastructure`: local service definitions, PHP container, Nginx and alert-rule templates.
- `docs`: source provenance, decisions, state flows, schema notes, QA and rollout guidance.

Do not run live transactions or enable external integrations before the deferred decisions, provider-specific adapters and acceptance checks are complete. Backend conventions use the current [Laravel routing](https://laravel.com/docs/13.x/routing) and [Sanctum](https://laravel.com/docs/13.x/sanctum) APIs.

Phase 2 identity delivery: see [implementation, verification and remaining gates](docs/qa/phase-two.md).

Phase 3 catalog delivery: see [implementation, setup, verification and remaining gates](docs/qa/phase-three.md).

Phase 4 pricing delivery: see [lifecycle, API inventory, setup, verification and remaining gates](docs/workflows/pricing-lifecycle.md).
