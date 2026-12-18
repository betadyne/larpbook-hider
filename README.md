<div align="center">

<img src="./public/icon/128.png" width="96" height="96" alt="Larpbook Hider logo" />

# Larpbook Hider

*Hide Facebook Web posts that match keywords, phrases, emojis, or regular expressions.*

[![Chromium MV3](https://img.shields.io/badge/Chromium-MV3-2a78d6?style=flat-square&logo=googlechrome&logoColor=white)](#chrome-and-chromium-based-browsers)
[![Firefox 140+ MV3](https://img.shields.io/badge/Firefox-140%2B%20MV3-ff7139?style=flat-square&logo=firefoxbrowser&logoColor=white)](#firefox-140)
[![Content script size](https://img.shields.io/badge/Content%20script-%3C15%20KB%20gzipped-1f3a70?style=flat-square)](#features)
[![Zero telemetry](https://img.shields.io/badge/Privacy-Zero%20telemetry-2e7d32?style=flat-square)](#permissions-and-privacy)
[![GitHub Releases](https://img.shields.io/badge/Download-GitHub%20Releases-24292f?style=flat-square&logo=github&logoColor=white)](https://github.com/betadyne/larpbook-hider/releases)

[Features](#features) · [Hide modes](#hide-modes) · [Installation](#installation) · [Quick start](#quick-start) · [Permissions and privacy](#permissions-and-privacy) · [Build from source](#build-from-source)

</div>

<p align="center">
  <img src="./.github/assets/options.webp" width="820" alt="Larpbook Hider Options page with four sample rules, status filters, and rule counters" />
</p>

Larpbook Hider is a Manifest V3 browser extension for Chromium-based browsers and Firefox 140+. It hides posts on `www.facebook.com` and `web.facebook.com` that match your keywords, phrases, emojis, or regular expressions. The content script is plain TypeScript under 15 KB gzipped and loads no frontend framework into Facebook tabs. All matching and storage run locally in your browser with zero external network requests.

## Features

- Filter posts by single words, multi-word phrases, punctuation such as `C++` and `#spoiler`, Unicode text, compound emojis, Facebook `<img alt>` emojis, or `/u` regular expressions.
- Toggle Unicode-aware whole-word matching, case sensitivity, and regex mode. The regex editor validates `/u` syntax as you type and rejects empty, match-all, and unsafe ReDoS patterns.
- Scope each rule to Home Feed, Groups, Search, or Direct / Tagged posts. Larpbook Hider skips group admin moderation queues, post composers, and nested comment replies.
- Set mute durations to Forever, 24 Hours, 7 Days, or 30 Days. When a temporary rule expires, open Facebook tabs stop matching it and restore hidden posts without reloading. Expired rules stay under the Expired filter until you reactivate or clear them.
- Apply rule changes without reloading Facebook. Adding a keyword, flipping the master switch, or changing the hide mode updates open Facebook tabs live.
- Run up to 1,000 rules, including up to 50 regex rules, through an Aho-Corasick matcher. The content script reads semantic and ARIA attributes rather than obfuscated Facebook CSS classes and tracks DOM nodes with `WeakMap`.
- Export rules and display settings to versioned JSON with schema version 1. Import backups in Merge mode or Replace mode with atomic validation.

## Hide modes

Choose how Larpbook Hider hides matching posts on Home Feed, Groups, and Search pages from the Display & behavior tab on the Options page.

<table>
  <thead>
    <tr>
      <th>Complete Hide</th>
      <th>Placeholder Banner</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>This is the default mode. It removes matching posts from the feed.</td>
      <td>This mode replaces each matching post with an inline banner that names the matched rule and includes a <strong>Show</strong> button.</td>
    </tr>
    <tr>
      <td align="center" valign="top">
        <img src="./public/previews/hide-mode-complete.webp" width="400" alt="Facebook feed with a matching post completely hidden" />
      </td>
      <td align="center" valign="top">
        <img src="./public/previews/hide-mode-placeholder.webp" width="400" alt="Facebook feed with a matching post replaced by an inline banner and Show button" />
      </td>
    </tr>
  </tbody>
</table>

> [!NOTE]
> Direct / Tagged posts, including notification modals, single-post permalinks, and `/photo/` pages, show a static card that reads `This post is hidden by the extension` with a **See anyway** button. Facebook's native Close button stays clickable.

## Installation

> [!NOTE]
> Larpbook Hider distributes prebuilt ZIP files through [GitHub Releases](https://github.com/betadyne/larpbook-hider/releases) rather than paid browser web stores. Download a release package below, or [build from source](#build-from-source).

Pick the ZIP file for your browser on the [Releases](https://github.com/betadyne/larpbook-hider/releases) page:

| Browser | Release file | Install method |
| --- | --- | --- |
| Chrome, Edge, Brave, Vivaldi, Opera, Helium | `larpbook-hider-*-chrome.zip` | Extract the ZIP file and click **Load unpacked** |
| Firefox 140+ | `larpbook-hider-*-firefox.zip` | Load the ZIP file from `about:debugging` or `about:addons` |

### Chrome and Chromium-based browsers

This package runs on Google Chrome, Microsoft Edge, Brave, Vivaldi, Opera, Helium, and other Chromium-based browsers.

1. Download `larpbook-hider-*-chrome.zip` from [GitHub Releases](https://github.com/betadyne/larpbook-hider/releases).
2. Extract the ZIP file into a permanent folder on your computer. Keep this folder in place after installing.
3. Open your browser's extensions page:
   - Chrome or Helium: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
4. Turn on **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the extracted folder that contains `manifest.json`.
6. Reload any open Facebook tabs to start filtering.

> [!TIP]
> Manually loaded Chromium extensions do not auto-update. To update, extract the new ZIP file over the same folder and click the reload button on the Larpbook Hider card in `chrome://extensions`. Your browser keeps your saved rules.

### Firefox 140+

1. Download `larpbook-hider-*-firefox.zip` from [GitHub Releases](https://github.com/betadyne/larpbook-hider/releases). You do not need to extract it.
2. Open `about:debugging#/runtime/this-firefox` in the address bar.
3. Click **Load Temporary Add-on...** and select the downloaded ZIP file, or select `manifest.json` if you extracted it.

> [!IMPORTANT]
> In standard Firefox Release, add-ons loaded from `about:debugging` are temporary, so you must load the ZIP file again after restarting Firefox. Firefox keeps your saved rules in your profile while the extension ID stays the same.
>
> For a persistent unsigned install, use Firefox Developer Edition, Firefox Nightly, LibreWolf, or Zen Browser. Open `about:config` and set `xpinstall.signatures.required` to `false`. Then open `about:addons`, click the gear icon, choose **Install Add-on From File...**, and select the downloaded ZIP file.

## Quick start

<table>
  <tbody>
    <tr>
      <td valign="top">
        <ol>
          <li>Pin the extension icon to your toolbar and open <code>www.facebook.com</code> or <code>web.facebook.com</code>.</li>
          <li>Enter a keyword or phrase in the popup to hide matching posts across Home Feed, Groups, Search, and Direct / Tagged views. The popup counter updates live for the active tab.</li>
          <li>Flip the top-right master switch to pause filtering and restore all hidden posts without deleting your rules.</li>
          <li>Click <strong>Manage rules &amp; settings</strong> to open the Options page. There you can edit regex rules, whole-word and case-sensitive flags, scopes, expiration timers, feed hide mode, and JSON backups.</li>
        </ol>
      </td>
      <td align="center" valign="top" width="320">
        <img src="./.github/assets/popup.webp" width="300" alt="Larpbook Hider toolbar popup with the master toggle, hidden post count, and quick-add input" />
      </td>
    </tr>
  </tbody>
</table>

## Permissions and privacy

Larpbook Hider requests three Manifest V3 permissions and host access for two Facebook domains:

| Permission or host | Purpose |
| --- | --- |
| `storage` | Saves your mute rules and display settings in `browser.storage.local`. |
| `alarms` | Marks expired temporary rules as disabled on an hourly schedule so they appear under the Expired filter. |
| `activeTab` | Queries the active Facebook tab from the popup to show the hidden post count. |
| `*://www.facebook.com/*`, `*://web.facebook.com/*` | Injects the content script only on Facebook Web pages. |

All matching and storage happen locally in your browser. Larpbook Hider sends zero telemetry, loads no remote configuration, and declares `data_collection_permissions: { required: ["none"] }` in the Firefox manifest.

## Build from source

<details>
<summary>Show build and development commands</summary>

### Prerequisites

- [Node.js](https://nodejs.org/) 20 or newer
- [pnpm](https://pnpm.io/) 10 or newer

### Clone and build

```bash
git clone https://github.com/betadyne/larpbook-hider.git
cd larpbook-hider
pnpm install

# Build Chrome and Chromium MV3 to .output/chrome-mv3/
pnpm run build

# Build Firefox MV3 to .output/firefox-mv3/
pnpm run build:firefox
```

Load `.output/chrome-mv3/` via **Load unpacked** in Chromium-based browsers, or load `.output/firefox-mv3/manifest.json` from `about:debugging#/runtime/this-firefox` in Firefox.

### Available scripts

| Command | Description |
| --- | --- |
| `pnpm run dev` | Starts the WXT dev server for Chrome MV3. |
| `pnpm run dev:firefox` | Starts the WXT dev server for Firefox MV3. |
| `pnpm run build` | Builds the production Chrome MV3 package. |
| `pnpm run build:firefox` | Builds the production Firefox MV3 package. |
| `pnpm run zip` | Packages the Chrome MV3 ZIP file in `.output/`. |
| `pnpm run zip:firefox` | Packages the Firefox MV3 ZIP file and sources ZIP file in `.output/`. |
| `pnpm run typecheck` | Runs WXT type generation, `tsc --noEmit`, and `svelte-check`. |
| `pnpm run check` | Runs Biome lint and format checks. |
| `pnpm run test` | Runs the Vitest unit test suite. |

</details>
