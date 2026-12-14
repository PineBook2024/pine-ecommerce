# Pine Book Publishing homepage implementation

The storefront homepage uses the supplied reference's section order and green/gold editorial direction, with responsive spacing adjusted for this repository. Pine Book Publishing branding remains throughout.

Implemented sections: announcement bar; logo/search/account/wishlist/cart header; category navigation; Brighter Days hero; category tiles; New This Week; Curated for Brighter Living; Bestsellers; Featured Collections; Staff Picks; Kids' Books; Little Readers; Recently Viewed; Trending Now; Everyday Moments; brand benefits; newsletter and footer.

## Data and functionality

- Product cards use the existing public catalog and approved edition prices, including promotional display prices and compare-at prices when supplied. No ratings, discount amounts, sales totals or free-shipping promises are fabricated.
- Existing uploaded covers are rendered when available. Books without covers receive a branded CSS editorial cover using their real title and author.
- Bestseller, staff-pick and trending rows use matching published CMS collections (`bestsellers`, `staff-picks`, `trending`) when configured. Until those collections exist, they display selections from the published catalog; they do not calculate sales rankings.
- Kids' Books queries the real `children` category. The current catalog has no matching published books, so its designed empty state is shown until content is added.
- Recently Viewed stores only a capped list of book IDs in this browser and resolves them against the current published catalog; browsing another account does not expose server-side history.
- Quick Add calls the existing cart API with the edition currency and market. All eligibility and availability decisions remain server-authoritative.
- Search, wishlist, account and footer links use existing routes. CMS offers remain visible.
- Newsletter subscription uses existing account marketing preferences. Guests are prompted to sign in; the UI does not claim to send email. Outbound marketing delivery still requires the existing external configuration.
- The obsolete standalone storefront loading screen was removed so the server-rendered homepage is available without JavaScript. Normal client navigation retains the existing page until its destination is ready.

## Free React Bits animations

The user approved the free library in place of React Bits Pro Text Morph. Actual free upstream BlurText and AnimatedContent source is included under `apps/storefront/src/components/react-bits`, with the upstream license retained. Dependencies are Motion and GSAP. Local React 19 adaptations update callback refs in effects, retain the initial phase in state and schedule trigger changes on an animation frame. No lint rules were disabled. Reduced motion and no-JavaScript display are supported.

## Image assets and generation prompts

Built-in image_gen was used for the two new editorial photos. They were copied into the repository and converted to optimized WebP delivery assets; original generated images remain in the Codex image output folder. No text or logo was baked into the photographs.

- `apps/storefront/public/home/reading-room.webp`: Generated hero/background photo.
- `apps/storefront/public/home/little-readers.webp`: Generated children's reading-nook banner.
- `apps/storefront/public/home/study-nook.webp`: Optimized copy of the user's previously supplied study-nook photo.

Hero prompt:

> Create one photorealistic premium bookstore website HERO BACKGROUND photo, cinematic wide landscape composition 3:2 or wider. A tranquil dark forest-green reading room with walnut bookcases, warm golden late-afternoon sunlight, trailing lush green indoor plants. On the RIGHT HALF a beautiful stack of three green and cream clothbound books with subtle gold tooling, steaming cream ceramic coffee mug, glowing small candle, soft oatmeal knitted blanket on wooden coffee table. Background softly blurred with warm bokeh. LEFT HALF is moody deep emerald green negative space with softly blurred leaves, reserved for white website heading overlay, no foreground objects. Sophisticated editorial photography, tactile linen and paper textures, cozy and welcoming. No writing, no letters, no typography, no logos, no watermark, no people. This is a real photo asset for Pine Book Publishing homepage, not a website mockup or UI screenshot.

Children's banner prompt:

> Photorealistic premium children's bookstore lifestyle banner BACKGROUND, wide landscape composition. Cozy enchanted reading nook at dusk, forest-green curtains and bookshelves, warm fairy lights. RIGHT side: charming soft brown teddy bear next to a small stack of beautiful pale blue and buttery yellow hardback children's books without writing, tiny glowing star shaped night light, knitted cream blanket and lush potted plant. LEFT half: very dark green softly blurred negative space for a website heading overlay. Warm amber light with cinematic shallow depth of field. Refined real commercial editorial photography, touchable cloth and paper textures, no cartoons, no humans, no writing, no lettering, no logo, no watermark, no website UI. A cohesive companion image to a luxurious dark green bookstore and coffee website.

## Verification

The homepage browser suite covers desktop section structure, real book detail navigation, search, persistent recently-viewed IDs, real cart API handling, mobile navigation and overflow, guest newsletter messaging, no-JavaScript content and reduced motion. Existing pricing and CMS workflows are also checked to preserve display and publication behavior. No live payments, payouts, production fulfillment, newsletter delivery service or deployment was activated.

Final verification: storefront production build (including TypeScript) and ESLint passed. All 9 browser tests passed across storefront-home.spec.ts, phase-four.spec.ts and phase-eight.spec.ts. Desktop and mobile screenshots are saved in test-results/pine-home-desktop.png and test-results/pine-home-mobile.png. Local storefront preview: http://localhost:3240.

## Landing-page graphics, scrolling and theme integration

All requested libraries are now used in the storefront:

- Motion (`motion/react`): existing text animation plus a spring-driven scroll progress indicator.
- WebGL + Three.js + React Three Fiber: a lazy-loaded transparent hero Canvas rendering 64 golden light particles with a custom shader. The original photo remains the background. Pixel ratio is capped at 1.35 and the renderer requests low-power graphics.
- Lenis: smooth wheel scrolling on the landing page, with native touch scrolling and nested-scroll support. GSAP ScrollTrigger is synchronized to native Lenis scroll events; anchor alignment uses the existing CSS scroll padding.
- next-themes: a header light/dark toggle, persisted under `pine-color-theme`, with pre-paint theme application and matching storefront colors. Default theme stays light; system theme is supported by the provider.

The WebGL scene unmounts when the hero is out of view or the browser tab is hidden. Reduced-motion mode bypasses the scene and Lenis; Motion's decorative progress bar is hidden. A React error boundary and Canvas fallback preserve the photographic hero and normal navigation when WebGL is unavailable. Geometry and shader materials are owned and disposed by React Three Fiber. No remote models, textures or paid animation assets are required.

Latest verification: storefront build, TypeScript and ESLint passed. All 5 browser tests passed across storefront-experience.spec.ts and storefront-home.spec.ts, including real WebGL context creation, persisted theme after reload, Lenis activation, scrolling, desktop/mobile flows, reduced motion, blocked-WebGL fallback and no-JavaScript content. Additional previews: test-results/pine-home-dark.png and test-results/pine-home-dark-mobile.png.
