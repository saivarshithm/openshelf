# Contributing to OpenShelf

Please follow our [Code of Conduct](CODE_OF_CONDUCT.md) when suggesting apps, reviewing changes or joining discussions.

## Suggest a correction or an app

Only humans may write and submit issues or pull requests. AI agents and bots may not submit them. The human-only workflow closes submissions from accounts GitHub identifies as bots. It cannot identify all AI use through personal accounts.

Check the directory for your device first. Use Suggest an app, or choose the appropriate issue template in the repository. An issue may become public. Never include personal information or secrets.

Use the [suggestion form](https://saivarshithm.dev/openshelf/#suggest) to share the app name, one platform, the official website or source repository and a task the app helps you do. Include the license and installer if you know them. No code changes are needed. A GitHub account is required to submit the public issue.

Maintainers check for duplicates, verify the license and official platform download, then review the listing before publication. If you built the app, please mention that.

## Approve a suggestion on GitHub

A suggestion is a public issue. It does not require a second pull request. Code pull requests always require manual review and merging.

1. Review the app, attribution rights, license, supported platform, free release and exact download. Check that the submitter is human. A reaction has no effect.
2. Complete the labeled fields in the issue body before approving. Use a title starting with **Suggest** and keep the submitter’s checked declaration. The automatic path needs App, Platform, Description, Category, a canonical GitHub Source (or GitHub Project) and an official Download. For new icons include a Logo URL for a publisher PNG in the same repository on raw.githubusercontent.com. Prefer a commit-pinned path. A matching icon on another platform is reused. Give the official homepage as Project for same-domain downloads. Leave License empty for GitHub detection or use the matching SPDX ID.
3. The repository owner adds [approve-app](https://github.com/saivarshithm/openshelf/labels/approve-app). Check [Publish approved app](https://github.com/saivarshithm/openshelf/actions/workflows/approve-app.yml). It rechecks the original issue, validates the repository and license, matches GitHub packages against a stable release, builds the catalog and runs tests. It never downloads an installer. Successful changes go directly to main. It requests a Pages refresh and closes the issue once queued. Check [Pages](https://github.com/saivarshithm/openshelf/actions/workflows/pages.yml) for completion.
4. If checks fail before the push, correct the details, review again, remove the label and reapply it. If the commit landed but deployment failed, rerun Pages and check the issue manually. Removing the label after a push does not undo a commit.

Use manual review for non-GitHub projects, paid options, ambiguous packages, special attribution requirements and unsupported licenses. Never approve a submission just because automatic checks pass. No extra access token is required.

## Add an app

1. Edit the relevant file in [Windows](windows/apps.json), [macOS](macos/apps.json), [iOS](ios/apps.json) or [Android](android/apps.json). Preserve the other directories.
2. Check for a free usable release and an open-source license. Use a stable official file if available. A GitHub download must target the publisher's release asset. Use a specific store listing or the publisher's download page when needed. Avoid tracking links and untrusted mirrors.
3. Match the existing object format. Use a short category, an original description, a verified SPDX `license` (when not automatically detected from GitHub), and a lowercase PNG filename without the extension for the icon. Supply the authorized icon under site/icons/ and document its origin and any required attribution. Include architecture if the link requires it. Set `"paid": true` (and `"free": false` if not free) when applicable so `Open Source`, `Free`, and `Paid` tags stay accurate.
4. Use `App Store` or `Google Play` for store links, `Get app` for a download page, or the actual package type (`EXE · x64`, `MSI · x64`, `DMG`, `APK`, `IPA`, etc.) for a direct official file. Never infer that a store rejected an app.
5. Run `node src/build.mjs` and `node --test` with Node.js 22 or newer. Check the website and include generated pages and the platform README in your pull request. New links remain unverified until the next trusted refresh.

Contribute only material you have permission to share under the [terms](docs/TERMS.md). Describe your testing, source license and logo provenance in the pull request.
