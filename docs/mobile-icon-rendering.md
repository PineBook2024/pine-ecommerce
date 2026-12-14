# Mobile icon rendering fix

The shared welcome, authentication and home icon components previously passed SVG data URLs through `expo-image`; social icons also used SVG image assets. These paths rendered in the browser but did not display reliably in the reported native Android app.

Installed the Expo SDK 57 compatible `react-native-svg` 15.15.4 with `expo install`. All three shared icon components now render vector markup through the native SVG renderer. Apple, Google and Facebook use a shared native SVG component with the existing vector artwork. Dimensions, colors and enclosing button/input behavior were preserved. Decorative SVGs are hidden from accessibility services while their parent controls keep their labels; native-only accessibility props are omitted on web to avoid DOM warnings.

Verification completed:

- Mobile TypeScript and ESLint passed.
- A browser regression test checks actual SVG paths and nonzero geometry on welcome, sign-in, registration, password recovery and home; no SVG data-URL image fallback remains.
- Android build succeeded in 2m 34s, then the updated debug APK was installed on the connected TECNO KI5q.
- Native screenshots visually confirmed welcome feature/social icons, sign-in and registration input/tab/button icons, and home search/filter/notification/bottom-navigation icons.
- Browser console check confirmed no rendering errors after correcting the web accessibility prop.

A fresh native build is required when installing this dependency; a JavaScript-only refresh of an older APK cannot add the SVG native module. After installation, JavaScript icon updates load normally through Metro.

During phone verification, Metro bound to IPv6 localhost while USB forwarding needed IPv4. The running verification server uses port 8082 with `--host lan` and `REACT_NATIVE_PACKAGER_HOSTNAME=127.0.0.1`; USB port 8082 forwards to host port 8082. The app bundle was then opened through the development-client intent. Local backend connectivity and production configuration were not changed by this icon fix.
