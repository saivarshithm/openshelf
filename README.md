# [![OpenShelf — Free, open-source apps for every device](docs/media/openshelf-banner.png)](https://saivarshithm.dev/openshelf/)

[Browse OpenShelf](https://saivarshithm.dev/openshelf/) · [Suggest an app](https://github.com/saivarshithm/openshelf/issues/new?template=suggest.md)

Find free, open-source software for your device. Each platform has a separate illustrated directory, catalog and app guide. Start with the platform you use.

| Platform | What you’ll find |
| --- | --- |
| [Windows apps](windows/README.md) | Desktop software for editing, streaming, security, file management and development. |
| [macOS apps](macos/README.md) | Mac utilities for window management, system monitoring, clipboard history, video and text editing. |
| [iOS apps](ios/README.md) | iPhone and iPad apps for maps, workouts, reading, social networking and file sync. |
| [Android apps](android/README.md) | Music, podcasts, workouts, authentication, photos and app management. |

Every platform guide includes logos, descriptions, publisher websites, installation options and source links. On the website you can search within one platform, filter by category, sort by GitHub stars and check download types.

Applications are labeled consistently with **Open Source**, **Free** and **Paid** tags across the website and Markdown tables. Direct publisher packages (such as `.apk`, `.exe`, `.msi`, `.dmg` and `.ipa` installers) are listed alongside store listings; review the [download policies](docs/TERMS.md) before installing.

## OpenShelf favorites

These six apps are featured OpenShelf favorites for Windows. Open a profile for installation options, source links and app details.

![Favorite](docs/badges/star.svg) OpenShelf favorite · ![Open source](docs/badges/oss.svg) Open Source · ![Free](docs/badges/free.svg) Free · ![Paid](docs/badges/paid.svg) Paid option, when applicable

| <img src="site/icons/obs.png" width="42" alt=""> | <img src="site/icons/sharex.png" width="42" alt=""> | <img src="site/icons/zed.png" width="42" alt=""> | <img src="site/icons/libreoffice.png" width="42" alt=""> | <img src="site/icons/mpv.png" width="42" alt=""> | <img src="site/icons/vscodium.png" width="42" alt=""> |
| :---: | :---: | :---: | :---: | :---: | :---: |
| [OBS Studio](https://saivarshithm.dev/openshelf/windows/obs.html) | [ShareX](https://saivarshithm.dev/openshelf/windows/sharex.html) | [Zed](https://saivarshithm.dev/openshelf/windows/zed.html) | [LibreOffice](https://saivarshithm.dev/openshelf/windows/libreoffice.html) | [mpv](https://saivarshithm.dev/openshelf/windows/mpv.html) | [VSCodium](https://saivarshithm.dev/openshelf/windows/vscodium.html) |

## Repository map

- Each platform folder holds its catalog and generated app guide.
- `src/` holds page templates, the static builder, JSON API exporter (`api.mjs`), logo verifier/fetcher (`logos.mjs`), reviewed app scaffolder (`add-app.mjs`, `parse-issue.mjs`), and scheduled refresh code.
- `site/` holds the browsable pages, icons, shared assets, and static JSON API (`site/api/v1/`).
- `data/` holds the offline snapshots. `tests/` covers both builds and automation tools.
- `docs/` holds policies, badges and maintenance notes.

## JSON API

OpenShelf publishes read-only JSON feeds alongside the website for updates, logos and catalog integrations:

- `api/index.json` — API discovery index
- `api/v1/catalog.json` — full directory catalog with repository stats, licenses, tags and release info
- `api/v1/windows.json`, `api/v1/macos.json`, `api/v1/ios.json`, `api/v1/android.json` — per-platform catalogs
- `api/v1/categories.json` — categories and app counts
- `api/v1/updates.json` — outdated release alerts, archived repos and link-check status
- `api/v1/logos.json` — verified PNG logo manifest (dimensions and SHA-256 checksums)

## Preview

[![OpenShelf homepage with search and four platform drawers](docs/media/openshelf-thumbnail.png)](https://saivarshithm.dev/openshelf/)

Open [index.html](site/index.html) in a browser. The homepage suggests a platform locally. Select an app for its profile, available preview, download and repository details. The four platform links load independent pages. Search and sorting work locally without network access. No account or build step is needed to browse.

## Contribute

Only people may write and submit issues and pull requests. AI agents and bots may not submit either. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) before making changes.

[Deployment and maintenance](docs/MAINTENANCE.md) · [Security](SECURITY.md) · [Privacy](docs/PRIVACY.md) · [Copyright and attribution](docs/COPYRIGHT.md) · [Terms](docs/TERMS.md)

OpenShelf is independent of the publishers and stores. Each app has its own license. No installer binaries are hosted in this repository.
