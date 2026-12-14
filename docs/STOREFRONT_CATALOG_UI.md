# Premium Pine catalog UI

The books page follows the supplied `Premium Pine Bookstore Filter Layout.png`: photographic hero, cream filter sidebar, four-column desktop catalog, responsive mobile layout, grid/list controls, quotation, and compact catalog footer.

The original user-supplied image is stored at `apps/storefront/public/home/premium-bookstore-reference.png`. CSS uses the hero region as a decorative background. `ReferenceCover` uses the six cover regions as image sprites, keyed by the matching published book slug; uploaded catalog covers take precedence. No database cover records were overwritten.

`BookCard` provides the same design across catalog, homepage shelves, collections, authors, and recently viewed. Product detail uses the same reference artwork. Prices, availability, and any review stars remain based on actual API data; sample review counts in the reference are not fabricated.

Wishlist hearts use the authenticated wishlist REST API. The layout initializes saved IDs from the current account, one shared provider synchronizes repeated cards, and mutations only update the saved state after the API succeeds. Guest users receive a sign-in link. Save/remove persistence is covered by a real-account browser test.

Filters retain GET query contracts and USD/CAD market links. Adding products still opens the cart drawer without navigating; View cart retains the selected cart currency and market.

Validation: production build and ESLint; browser coverage in `tests/e2e/premium-catalog.spec.ts`, storefront pages, homepage, and cart drawer suites. Desktop/mobile snapshots are written to `test-results/premium-books-*.png`.
