# ima-flow

Official zero delay parallel audio and download extension (`github.ima.flow`) by **Hunter**, the creator of **[IMA](https://github.com/hunter-pkg/IMA-Music)**.

## Source Priority Tiers
1. **Monochrome / HiFi FLAC** (`eu-central.monochrome.tf` or custom HiFi endpoint, ISRC matched)
2. **Official JioSaavn 320k AAC** (direct `www.jiosaavn.com` API for Malayalam, Indian, and global tracks)
3. **YouTube Music InnerTube** (sub second universal fallback)

## Features
* Parallel source racing via `myspoti.http.all()` for instant automatic playback inside IMA beta
* Automatic 15 minute mirror circuit breaker so dead FLAC endpoints never stall playback
* Full live streaming and offline download support

## Install in IMA
1. Open **Settings > Extensions > Install from an address** and paste `https://github.com/hunter-pkg/ima-flow`, or download `ima-flow.zip` from **Releases** and use **Install from a file**.
2. Open **Settings > Sources** and place **ima-flow** above **Spotify**.

## Credits
Built and maintained by **Hunter** (`hunter-pkg`), creator of **[IMA](https://github.com/hunter-pkg/IMA-Music)**.
