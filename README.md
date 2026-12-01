# JHenTai Nitro

A native UIKit + Liquid Glass [NitroUI](https://nitro-ui.com/) fork of JHenTai built for **iPhone Duo** and iOS.

## Features

- **Native UIKit & iOS 27 Liquid Glass**: Renders directly to native UIKit views with Hermes bytecode and automatic iPhone Duo trailing vertical Liquid Glass tab bar and navigation chrome.
- **Fold-Aware iPhone Duo Layouts**:
  - **Browse Cover Wall**: 4-column (`2 + 2` split cleanly around the center fold) in open landscape; 2-column on outer display / portrait.
  - **Book Dossier**: Side-by-side detail view around the fold with individually cropped page contact sheet (`Image.cropAsync`) and comments.
  - **Two-Page Book Reader**: Automatic two-page spread around the vertical fold (`Book RTL` / `LTR`, `±1 Shift` cover offset, Split Companion drawer, smoked Liquid Glass Light HUD), automatic single-page mode on outer display / portrait, and Tabletop L-Fold deck on horizontal fold.
- **Full E-Hentai / ExHentai Login & Cookie Tools**:
  - Native full-screen `WKWebView` **Web Login** with iOS Password Manager AutoFill support and automatic `ipb_member_id`, `ipb_pass_hash`, `sk`, and `igneous` retrieval.
  - Direct **Password Login** and **Cookie Login** (clipboard auto-detect, `Paste & Parse`, Online / WebView-Assist / Skip verification).
  - One-tap **Refresh Igneous** and per-cookie copy in Settings.
- **Side-by-Side Install**: Uses bundle ID `top.jtmonster.jhentai.nitro` so it installs cleanly alongside Flutter JHenTai (`top.jtmonster.jhentai`).

## Install via AltStore / SideStore

Add the AltStore source URL:

```text
https://raw.githubusercontent.com/ChronoStriker1/JHenTaiNitro/main/altstore/source.json
```

- **AltStore:** `altstore://source?url=https://raw.githubusercontent.com/ChronoStriker1/JHenTaiNitro/main/altstore/source.json`
- **SideStore:** `sidestore://source?url=https://raw.githubusercontent.com/ChronoStriker1/JHenTaiNitro/main/altstore/source.json`

Or grab the `.ipa` directly from [GitHub Releases](https://github.com/ChronoStriker1/JHenTaiNitro/releases).

## Development

```bash
bun install
bun run typecheck
bun run ios
```
