# OpenShelf

[Browse OpenShelf](https://saivarshithm.github.io/openshelf/) · [Suggest an app](https://github.com/saivarshithm/openshelf/issues/new?template=suggest.md)

Find free, open-source software for your device. Each platform has a separate illustrated directory, catalog and app guide. Start with the platform you use.

| Platform | What you’ll find |
| --- | --- |
| [Windows apps](windows/README.md) | Desktop software for editing, streaming, security, file management and development. |
| [macOS apps](macos/README.md) | Mac utilities for window management, system monitoring, clipboard history, video and text editing. |
| [iOS apps](ios/README.md) | iPhone and iPad apps for maps, workouts, reading, social networking and file sync. |
| [Android apps](android/README.md) | Music, podcasts, workouts, authentication, photos and app management. |

Every platform guide includes logos, descriptions, publisher websites, installation options and source links. On the website you can search within one platform, filter by category, sort by GitHub stars and check download types.

**Outside store** identifies a mobile package linked directly from its publisher. It does not mean the store rejected the app. Review the [download policies](docs/TERMS.md) before installing.

## Windows favorites

These six apps are marked as personal favorites in [Awesome Windows](https://github.com/0PandaDEV/awesome-windows). Open a profile for installation options, source links and app details.

![Favorite](docs/badges/star.svg) Favorite · ![Open source](docs/badges/oss.svg) Open source · ![Paid](docs/badges/paid.svg) Paid option, when applicable

| <img src="site/icons/obs.png" width="42" alt=""> | <img src="site/icons/sharex.png" width="42" alt=""> | <img src="site/icons/zed.png" width="42" alt=""> | <img src="site/icons/libreoffice.png" width="42" alt=""> | <img src="site/icons/mpv.png" width="42" alt=""> | <img src="site/icons/vscodium.png" width="42" alt=""> |
| :---: | :---: | :---: | :---: | :---: | :---: |
| [OBS Studio](https://saivarshithm.github.io/openshelf/windows/obs.html) | [ShareX](https://saivarshithm.github.io/openshelf/windows/sharex.html) | [Zed](https://saivarshithm.github.io/openshelf/windows/zed.html) | [LibreOffice](https://saivarshithm.github.io/openshelf/windows/libreoffice.html) | [mpv](https://saivarshithm.github.io/openshelf/windows/mpv.html) | [VSCodium](https://saivarshithm.github.io/openshelf/windows/vscodium.html) |

## Repository map

- Each platform folder holds its catalog and generated app guide.
- `src/` holds page templates, the builder and scheduled refresh code.
- `site/` holds the browsable pages, icons and shared assets.
- `data/` holds the offline snapshots. `tests/` covers both builds.
- `docs/` holds policies, badges and maintenance notes.

## Preview

Open [index.html](site/index.html) in a browser. The homepage suggests a platform locally. Select an app for its profile, available preview, download and repository details. The four platform links load independent pages. Search and sorting work locally without network access. No account or build step is needed to browse.

## Contribute

Only people may write and submit issues and pull requests. AI agents and bots may not submit either. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) before making changes.

[Deployment and maintenance](docs/MAINTENANCE.md) · [Security](SECURITY.md) · [Privacy](docs/PRIVACY.md) · [Copyright and attribution](docs/COPYRIGHT.md) · [Terms](docs/TERMS.md)

OpenShelf is independent of the publishers and stores. Each app has its own license. No installer binaries are hosted in this repository.
