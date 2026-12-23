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
| [Play texts](play/listing.txt) · [App Store texts](iphone/listing.txt) | English | Name, descriptions, keywords and release notes, one heading per store field. |
| [Play testing](play/testing.txt) · [TestFlight What to Test](iphone/testflight.txt) | English | Instructions for the two beta groups. Both open with the request not to place or pay for real orders. |

The screens are **native captures**, taken on 23 December 2026 from release builds of the merged redesign (`093b4aae`) on an iPhone Pro Max simulator and an Android 15 emulator, against an isolated API with synthetic data. The phone frame, background, headline and logo are composed around them. App content is not edited. The status bars are the systems’ own, set to 9:41 with full battery and signal. Home is shown with no Featured prints curated, so it carries no price labels. The live Home normally shows Featured prints with prices. Check the signed builds against each picture before any store change. In particular confirm options, shop chat availability, safe areas and iPhone navigation. Replace inaccurate scenes. [Apple’s accurate metadata guidance](https://developer.apple.com/app-store/review/guidelines/#accurate-metadata) applies to the build being described.

Do not upload the overview, both Android variants together, the old play-gallery frames, test instructions or QA evidence as screenshots. Beta distribution and public listing publication are separate decisions.

## Store rules

Read on the official pages on 23 December 2026. `node scripts/check-store.cjs` checks the sizes, the text lengths and that no store text or headline mentions a price or fee.

| Store | Rule |
|---|---|
| Apple [screenshots](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) | 1 to 10 per size, PNG or JPEG, no transparency. 1320 × 2868 is an accepted size for the large Dynamic Island iPhones. The page lists the medium size (1206 × 2622) as the required one and says App Store Connect scales the highest resolution down for smaller devices. Confirm the medium slot fills itself when uploading. |
| Apple [2.3 Accurate Metadata](https://developer.apple.com/app-store/review/guidelines/#accurate-metadata) | Show the app in use (2.3.3). No prices in names, subtitles, screenshots or previews (2.3.7). Fictional account data only (2.3.9). No other mobile platforms (2.3.10). |
| Apple [app](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/) and [version](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/) texts | Name 30, subtitle 30, promotional text 170, description 4,000 and What’s New 4,000 characters. Keywords 100 bytes. |
| Google Play [preview assets](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en) | 2 to 8 phone screenshots, PNG without transparency or JPEG, up to 8 MB, 320 to 3,840 px. At least four at 1080 × 1920 to be eligible for promotion. Taglines up to 20% of the picture. Alt text up to 140 characters. Feature graphic 1024 × 500. |
| Google Play [metadata](https://support.google.com/googleplay/android-developer/answer/9898842?hl=en) | No price, promotion, ranking or award claims in the pictures or the name. |
| Google Play [listing](https://support.google.com/googleplay/android-developer/answer/9859152?hl=en) and [release notes](https://support.google.com/googleplay/android-developer/answer/9859348?hl=en) | Name 30, short description 80, full description 4,000 and release notes 500 characters. |

## Build and validate

Run these from the client repository with Node 24. The renderer has its own lockfile. The validator and packer do not need Chrome. Rendering needs desktop Chrome or Chromium. Set `CHROME_PATH` if the executable is in a nonstandard location.

```sh
npm ci
npm ci --prefix docs/store/renderer --ignore-scripts --no-fund --no-audit
node scripts/check-store.cjs
# Web drafts, only to try a new design. This overwrites the native pictures in docs/store.
node scripts/store.cjs
node scripts/check-store.cjs --pack
```

The last step uses zip and unzip to produce `dist/GRIDGO-store-kit.zip` with the selected public-safe files and handoff documents. It checks dimensions, the header logo, yellow and black backgrounds, PNG color channels, opacity, private metadata, image sequence, duplicates, descriptions and [checksums](SHA256SUMS). The ZIP carries the committed series. Review the visual diff when fonts, OS or Chrome change. To check the pictures without installing packages, run `shasum -a 256 -c SHA256SUMS` from the kit directory.

## Substitute native captures

Use a dedicated test account and sample art. Make a private folder **outside Git** with subdirectories `iphone/` and `play/`. Put six full native PNGs into each, with the exact filenames, scene order and sizes above. Keep the status bar and only synthetic data. Match light, light, dark, light, dark, light. Check every capture for notifications, real data, tokens and private files.

```sh
node scripts/store.cjs --native /absolute/path/to/captures
```

This produces an independent `dist/store-native/` preview, two framed sets, a plain Android set, assets and checksums. It validates both inputs before rendering. The native builds supply their own system bars. The renderer skips control enlargements to keep their original position. Plain Android preserves the original sRGB content while stripping metadata. Verify all scenes and update alt text if the subject changes. Use only the directory from a successful run. To publish the set in the repository, copy the contents of `dist/store-native/` over `docs/store/` and run `node scripts/check-store.cjs`.

## Sources

- The two request routes, Home sections, artwork preview, tracker and shop conversation come from client code. See `docs/store/renderer/views.jsx` in the repo for the composition and `scenes.json` for copy, themes and image descriptions.
- The Market Day artwork is a purpose-made sample. The customer, shop, time, conversation and order are examples. The product photos in the web drafts use GRIDGO’s catalog starter assets. No user upload, contact information or production request is involved.
- The header and feature graphic render the app’s dark `GridgoLogo` directly from `components/GridgoLogo.tsx`. The gallery also uses Satoshi, GRIDGO’s icons and the printer from the timing screen. The app does not import the artwork tooling. Working files stay under `dist/store/`.
