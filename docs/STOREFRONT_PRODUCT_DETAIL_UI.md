# Product detail reference implementation

The shared `/books/[slug]` page follows the user-supplied Pine Book Publishing Product Page reference. Home's existing ShopHeader and global ShopFooter remain owned by the root layout.

- Responsive gallery with thumbnail controls, previous/next controls, active view indicators, and four presentation views. The supplied image is stored unchanged as `public/home/product-detail-reference.png`; the photograph region is rendered with CSS. The matching demonstration book uses that scene directly; other books use their actual uploaded cover or matching supplied reference cover over the scene. Uploaded covers take precedence.
- Edition tiles, quantity controls, fulfillment explanation, Add to bag, Save for later, actual price display, expandable coupon/price refresh controls, and trust information.
- Quantity remains capped at one for digital editions and twenty for print. API market, currency, SKU, and quantity contracts remain unchanged.
- Add to bag preserves the cart drawer and top-right toast. Save for later shares wishlist state with all existing product-card hearts.
- About/synopsis, language and edition facts, edition-detail links, code-native mountain illustration, published reader reviews, a working review-form trigger, and actual related catalog books.
- Reference discounts, pickup, loyalty points, review counts, and testimonials are not presented as actual platform capabilities or facts. Only available API editions, prices, promotions and reviews are displayed.

Verification: ESLint, production build including TypeScript, product gallery/review/quantity tests, responsive page screenshots, USD/CAD filters, global footer consistency, actual guest cart add/remove, and real-account wishlist synchronization. Tests are in `tests/e2e/product-detail-design.spec.ts` and the existing storefront/global footer suites. Screenshots are saved under `test-results/product-detail-reference-*.png`.
