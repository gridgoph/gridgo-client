# GRIDGO store artwork

[Open the large preview](preview.png) · [Firstmate handoff](FIRSTMATE.md) · [Release checks](release-checks.md) · [Image descriptions](alt-text.txt)

![Six iPhone layouts above the corresponding six Android layouts](preview.png)

## Choose a set

Every framed image uses the GRIDGO logo above the headline on a yellow and black background. The Play feature graphic uses the same logo. The screens keep their own colors in Light and Dark. The first two pictures answer what can be printed and when. The rest cover choosing a printer, checking the artwork, following a job and asking the shop a question. Keep the numbered order. The two Play sets tell the same story. Pick one set per placement.

| Files | Format | Use |
|---|---|---|
| [iphone/](iphone/) 01–06 | 1320 × 2868 RGB | iPhone 6.9-inch set. See [Apple’s size table](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/). The current app targets iPhone. |
| [play/](play/) 01–06 | 1080 × 1920 RGB | Android phones with captions and enlarged controls. |
| [play/frameless/](play/frameless/) 01–06 | 1080 × 1920 RGB | Full-screen Android alternative for a clean, UI-first listing. |
| [Feature graphic](play/feature.png) · [Play icon](play/icon.png) | 1024 × 500 RGB · 512 × 512 RGBA | Separate Play fields. The icon comes from the app. Keep the existing approved icon unless a replacement was requested. See [Play preview guidance](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en). |
| [What to test](iphone/testflight.txt) | English | Suggested TestFlight instructions. Use the actual release version’s notes for Play. |

These are English **review drafts**. They render the client’s React Native components offline through React Native Web. The frames, system bars and native navigation are composed. Enlargements use the rendered controls. Check the signed builds against each picture before any store change. In particular confirm prices, options, shop chat availability, safe areas and iPhone navigation. Replace inaccurate scenes. [Apple’s accurate metadata guidance](https://developer.apple.com/app-store/review/guidelines/#accurate-metadata) applies to the build being described.

Do not upload the overview, both Android variants together, the old play-gallery frames, test instructions or QA evidence as screenshots. Beta distribution and public listing publication are separate decisions.

## Build and validate

Run these from the client repository with Node 24. The renderer has its own lockfile. The validator and packer do not need Chrome. Rendering needs desktop Chrome or Chromium. Set `CHROME_PATH` if the executable is in a nonstandard location.

```sh
npm ci
npm ci --prefix docs/store/renderer --ignore-scripts --no-fund --no-audit
node scripts/check-store.cjs
# Regenerate only when the app or the design changes.
node scripts/store.cjs
node scripts/check-store.cjs --pack
```

The last step uses zip and unzip to produce `dist/GRIDGO-store-kit.zip` with the selected public-safe files and handoff documents. It checks dimensions, the header logo, yellow and black backgrounds, PNG color channels, opacity, private metadata, image sequence, duplicates, descriptions and [checksums](SHA256SUMS). The ZIP carries the committed draft series. Review the visual diff when fonts, OS or Chrome change. To check the pictures without installing packages, run `shasum -a 256 -c SHA256SUMS` from the kit directory.

## Substitute native captures

Use a dedicated test account and sample art. Make a private folder **outside Git** with subdirectories `iphone/` and `play/`. Put six full native PNGs into each, with the exact filenames, scene order and sizes above. Keep the status bar and only synthetic data. Match light, light, dark, light, dark, light. Check every capture for notifications, real data, tokens and private files.

```sh
node scripts/store.cjs --native /absolute/path/to/captures
```

This produces an independent `dist/store-native/` preview, two framed sets, a plain Android set, assets and checksums. It validates both inputs before rendering. The native builds supply their own system bars. The renderer skips control enlargements to keep their original position. Plain Android preserves the original sRGB content while stripping metadata. Verify all scenes and update alt text if the subject changes. Use only the directory from a successful run. The draft ZIP remains separate.

## Sources

- The two request routes, Home sections, artwork preview, tracker and shop conversation come from client code. See `docs/store/renderer/views.jsx` in the repo for the composition and `scenes.json` for copy, themes and image descriptions.
- The product photos use GRIDGO’s catalog starter assets for CAD plotting, flyers and custom apparel. The Market Day artwork is a purpose-made sample. The prices, time, conversation and order are examples. No device session, user upload, contact information or production request is involved in rendering.
- The header and feature graphic render the app’s dark `GridgoLogo` directly from `components/GridgoLogo.tsx`. The gallery also uses Satoshi, GRIDGO’s icons and the printer from the timing screen. The app does not import the artwork tooling. Working files stay under `dist/store/`.
