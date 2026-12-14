# Book Marketplace mobile

One Expo SDK 57 application for customers and approved sellers. Setup, development build and USB Android instructions: [root README](../../README.md).

Only `src/app` is a router root. Parenthesized groups do not create URL segments; `/shop`, `/seller` and `/account` are explicit and do not collide. Native tokens are stored in SecureStore; web preview tokens stay in memory. Backend authorization independently checks every request.

Use pnpm workspace commands; do not run a separate npm install in this directory. Run `pnpm --filter @books/mobile typecheck`, `pnpm --filter @books/mobile lint` and `pnpm --filter @books/mobile run export`. A bundle export does not verify a phone launch, store compliance or signing.
