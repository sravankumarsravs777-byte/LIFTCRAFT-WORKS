# LIFTCRAFT WORKS (LCW) — Transparent Animated Logo Assets

This folder holds the canonical transparent brand assets derived strictly from the official LIFTCRAFT WORKS logo (`#1A2C43` Navy `#192B43` open square frame + `#1E95D0` bright-blue `W` + `LIFTCRAFT WORKS` typography) with zero black/white bounding boxes.

## Generated Assets

| Asset | Format | Resolution / Spec | Purpose & Placement |
|---|---|---|---|
| `lcw-logo-static.png` | Transparent PNG (RGBA) | `851 × 288` px, flood-fill + 2px halo removal | Light/white/light-grey static fallback (`reducedMotion`, unsupported animated image fallback, SSR header fallback). Copied to `apps/website/public/brand/`, `apps/crm/public/brand/`, and `apps/technician-android/src/assets/brand/`. |
| `lcw-logo-static-on-dark.png` | Transparent PNG (RGBA) | `851 × 288` px (`#FFFFFF` wordmark & frame, `#1E95D0` bright `W`) | High-contrast static fallback on navy (`#071A32`) and dark surfaces without any white box. |
| `lcw-logo-loader.webp` | Animated Transparent WebP | `560 × 231` px, `72` frames @ `75ms` (`5.40s` seamless loop) | Primary animated web loader on white, transparent, and `#F5F6F8` light-grey surfaces across `apps/website` and `apps/crm`. |
| `lcw-logo-loader-on-dark.webp` | Animated Transparent WebP | `560 × 231` px, `72` frames @ `75ms` (`5.40s` seamless loop) | Adaptive high-contrast animated web loader on navy (`#071A32`) and dark surfaces. |
| `lcw-logo-loader.gif` | Animated Transparent GIF | `560 × 231` px, `64` deduplicated frames (`5.40s` loop) | Universal animated fallback for browsers or clients without animated WebP support. |
| `lcw-logo-loader.json` | Vector Lottie 5.7.4 JSON | `560 × 231`, `30 fps`, `165` frames (`5.50s`), 7 pure transparent vector layers | Resolution-independent vector Lottie asset for web/native Lottie runtimes (`apps/website/public/brand/`, `apps/crm/public/brand/`, `apps/technician-android/src/assets/brand/`). |
| `lcw_logo_splash.png` | Transparent Android Drawable PNG | Copied to `apps/technician-android/android/app/src/main/res/drawable-nodpi/lcw_logo_splash.png` | Native Android launch splash logo referenced by `drawable/splash_background.xml` (`#071A32` navy background, zero white card). |

## Animation Sequence (5.4s–5.5s Seamless Loop)

1. Smooth icon emergence from pure transparency (`alpha 0 → 1`).
2. Subtle bright-blue sweep traveling along the `W` accent stroke.
3. Full icon lockup settles cleanly.
4. `LIFTCRAFT` smooth left-to-right wipe reveal.
5. `WORKS` refined fade-in beneath `LIFTCRAFT`.
6. Restrained bright-blue specular shimmer across the complete lockup.
7. Three minimal synchronized loading dots pulse beneath the logo before cross-fading smoothly back to frame `0`.

## Reusable Components & Usage Rules

- **Website (`apps/website/components/loaders/LcwLoaders.tsx`)**:
  - `LCWPageLoader` rendered via `apps/website/app/loading.tsx` during route transitions (never blocks initial SSR HTML).
  - `LCWInlineLoader` rendered inside `HeroEnquiryCard` and `QuoteEnquiryForm` during enquiry submission and file upload validation.
- **CRM (`apps/crm/components/loaders/LcwLoaders.tsx`)**:
  - `LCWPageLoader` in `apps/crm/app/loading.tsx` and initial dashboard fetch (`apps/crm/app/page.tsx`).
  - `LCWSplashLoader` in `CrmShell` during session bootstrap.
  - `LCWInlineLoader` in `DataTable` and `CoverImageUploader`.
  - `LCWSyncLoader` in the dashboard hero strip during background refreshes.
- **Technician Android App (`apps/technician-android/src/components/LcwLoaders.tsx`)**:
  - Hardware-accelerated React Native `Animated` (`useNativeDriver: true`) implementation of `LCWLogoLoader`, `LCWSplashLoader`, `LCWPageLoader`, `LCWInlineLoader`, and `LCWSyncLoader`.
  - Automatically respects `AccessibilityInfo.isReduceMotionEnabled()` and accepts `reducedMotion`, `size`, `speed`, `backgroundMode`, `mode`, and localized `message`.
  - Integrated into `SplashScreen`, `JobDetailsScreen`, `SiteDetailsScreen`, `OfflineSyncStatusScreen`, and `UploadHubScreen` alongside native `res/drawable/splash_background.xml`.
