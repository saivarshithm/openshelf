# Operating OpenShelf

## Build and verify

Node.js 22 or newer is the only build dependency. Run these commands from the repository root.

```sh
node src/build.mjs
node --test
node src/build.mjs --publish
```

The normal build updates local HTML in `site/`, per-platform READMEs, and the static JSON API in `site/api/v1/`. The publish build writes public files under `_site/` (including `_site/api/v1/`). The CI workflow checks generated HTML/README/API files, local targets, platform tags, duplicate IDs, metadata and PNG signatures.

## Logos, screenshots, and adding reviewed apps

- Run `node src/logos.mjs --check` to audit all PNG logos for valid headers, dimensions and unused files.
- Run `node src/logos.mjs --fetch` to fetch missing PNG logos for already-reviewed `apps.json` entries (never runs against unreviewed submissions).
- Run `node src/previews.mjs` to inspect screenshot coverage across catalogs, or `node src/previews.mjs --discover` to locate and verify multiple screenshots from official websites, GitHub READMEs/fastlane metadata, and Apple App Store listings.
- After reviewing a human-submitted issue, maintainers can convert the issue body locally with `node src/parse-issue.mjs <issue.md>` and scaffold + validate a new entry with `node src/add-app.mjs --platform <os> --source <url> ...` (automatically discovering logo and screenshots) before committing.

## Link checks and stars

Run `node src/refresh.mjs` only after reviewing the platform URLs. It uses the GitHub, GitLab, and Apple iTunes Lookup APIs for stars, open issues, latest release notes/assets, store ratings, and screenshot metadata, plus HTTP `HEAD` (with a `Range: bytes=0-0` `GET` fallback when `HEAD` returns `403` or `405`) for publisher, download, preview and source status without downloading installer binaries. It writes `data/snapshot.json` and updates `data/contributors.json` from public GitHub commit authors. Failed contributor requests retain the last saved names. Rebuild to include the changes. Local unauthenticated GitHub requests can hit rate limits. Never commit a token.

A 403 can indicate automated requests were refused. A timeout cannot prove a service is offline. Investigate 404 and 410 results and unexpected HTML responses for direct files. These disable the affected download in the website build. No binaries are executed or verified. Check pinned versions against publisher release notes regularly. The build flags GitHub releases with different assets on app profiles. Update links manually after confirming the expected file, publisher and architecture.

The scheduled job builds from the checked-in snapshot, falling back to those star counts on API errors. It publishes an artifact without committing changes. Refresh and commit the offline snapshot separately when maintaining the repository. The optional browser refresh only updates stars for that visit.

## GitHub Pages

Choose GitHub Actions as the Pages source for a project at OWNER.github.io/REPOSITORY/. Enable Issues, GitHub Actions, and the required Pages deployment permissions. The deployment workflow runs on default-branch pushes to main or master, manual runs and a six-hour schedule. Scheduled runs can be delayed. The public site uses the last successful build. Project URLs are inferred from the standard Pages hostname. The saivarshithm.dev/openshelf/ project path also maps to the public repository. Other hosts use a local suggestion draft and omit repository-specific features.

Before launch, confirm the owner’s public contact route for privacy and rights requests, confirm brand and icon usage, choose a repository license if desired, and review the notices for the operator and intended audience. The policy text lives in PRIVACY.md, TERMS.md and COPYRIGHT.md. The site is independent of the projects listed.
