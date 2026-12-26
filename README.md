# ima-flow

Official zero delay parallel audio and download extension (`github.ima.flow`) built by **Hunter**, the creator of **[IMA](https://github.com/hunter-pkg/IMA-Music)**.

Designed specifically for the latest **IMA** beta builds, `ima-flow` eliminates sequential mirror timeouts by racing lossless FLAC and high bitrate AAC backends in parallel inside IMA's automatic lookup window.

## Key Features
* **Parallel 4 slot resolution:** Queries Monochrome FLAC, Qobuz Backup FLAC, JioSaavn 320k AAC, and YouTube Music InnerTube simultaneously via `myspoti.http.all()`.
* **Quality first ranking:** Prefers true 16 bit CD FLAC (or optional 24 bit Hi Res FLAC) over lossy streams while guaranteeing instant fallback if a public mirror is busy.
* **Automatic circuit breaker:** Places failing or rate limited FLAC mirrors on a 15 minute cooldown automatically so playback never stalls.
* **Regional metadata cleaning:** Strips soundtrack and guest credit tags for accurate Malayalam, Tamil, Hindi, and global catalog matching.
* **Full offline download support:** Works seamlessly with both live streaming and IMA offline downloads.

## Source Priority Tiers
1. **Monochrome / Tidal FLAC** (16 bit CD FLAC or 24 bit Hi Res, ISRC matched)
2. **Qobuz Backup FLAC** (`mls.kouzu.in`, ISRC matched)
3. **JioSaavn 320k AAC** (Fast regional Indian and mainstream catalog)
4. **YouTube Music InnerTube** (Sub second universal fallback)

## Installation in IMA
### Option 1: Install from GitHub (Recommended)
1. Open **IMA** and go to **Settings > Extensions > Install from an address**.
2. Paste `https://github.com/hunter-pkg/ima-flow` and confirm permissions.
3. Open **Settings > Sources** and place **ima-flow** above **Spotify**.

### Option 2: Install from Release Zip
1. Download `ima-flow.zip` from the [Releases](https://github.com/hunter-pkg/ima-flow/releases) page.
2. Open **Settings > Extensions > Install from a file** and select `ima-flow.zip`.

## Settings
* **Audio quality:** Switch between `CD Lossless FLAC` (default), `Hi Res FLAC`, and `Fast 320k AAC`.
* **Custom endpoints:** Point Monochrome or Qobuz Backup to your own proxy or Cloudflare Worker URL.
* **Clear cache and mirror cooldowns:** Reset cached stream entries and mirror cooldown timers in one tap.

## Credits
Created and maintained by **Hunter** (`hunter-pkg`), the creator of **[IMA](https://github.com/hunter-pkg/IMA-Music)**.
