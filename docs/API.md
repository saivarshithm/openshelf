# OpenShelf API

## Static feeds

Run `node src/build.mjs` at the repository root. The files in `site/api/` are ready for any static server. Discover the feeds in [api/index.json](../site/api/index.json). Published clients resolve paths relative to the OpenShelf site root.

| File under api/v1 | Contents |
| --- | --- |
| catalog.json | All reviewed platform listings |
| windows.json, macos.json, ios.json, android.json | Platform listings and category counts |
| apps/{platform}/{icon}.json | One app profile |
| categories.json, updates.json, logos.json | Category index, maintenance checks and icon inventory |
| trending.json | Ranked gains grouped by platform |
| activity.json | Project activity and star observations by listing ID, plus latest releases ordered by publication date |
| star-history.json | Observation times and public repository star totals |

To display the top five Android media apps from a published build, filter before taking the first five.

```js
const response = await fetch('https://saivarshithm.dev/openshelf/api/v1/trending.json')
if (!response.ok) throw new Error('OpenShelf HTTP ' + response.status)
const board = await response.json()
if (board.schemaVersion !== 1) throw new Error('Unsupported OpenShelf schema')
const top = board.platforms.android.filter(app => app.category === 'Media').slice(0, 5)
console.table(top)
```

### What counts as trending

OpenShelf computes its own rankings from the [GitHub repository API](https://docs.github.com/en/rest/repos/repos#get-a-repository). The initial observations combine a published REST snapshot with a GitHub GraphQL count query. Scheduled builds reuse the existing six-hour REST refresh. No personal stargazer data is collected.

The oldest and newest observations within seven days define one common interval. Read `from` and `to` for actual UTC timestamps. A new deployment may have less than a week of data. Only positive changes with valid counts at both endpoints qualify. Cached stale observations and untracked repositories are excluded. A repository can appear on multiple platforms in its assigned category. Ties share a position and display alphabetically. An empty array means no measured gains.

The Pages job reads the previous public history, limits it to catalog sources and appends a fresh observation. If history is unavailable the bundled observations provide a starting point. A long outage may require two fresh observations. Keep the history URL in `src/trending.mjs` aligned with the deployment if hosting a fork.

### Project activity

The activity feed uses the most recent observed GitHub push or GitLab activity date. Labels compare it with the observation time using 90 and 365 day thresholds. Archive status takes priority. A quiet repository may be stable. These signals cannot establish software safety. The release list includes the latest known dated release per listing. Check the stale flags before displaying saved information. Star charts use the same saved observations as the leaderboard and require at least two points.

## Optional Rust service

GitHub Pages hosts the files above. The Rust service runs separately for clients that need server-side queries. From the repository root, with Rust stable and a working native linker installed, run

```sh
node src/build.mjs
cargo test --locked --manifest-path service/Cargo.toml
cargo run --locked --release --manifest-path service/Cargo.toml
```

The service loads the generated catalog and rankings once at startup. Restart it after rebuilding or replacing the data. Set `OPENSHELF_DATA` to another feed directory such as `_site/api/v1` and `PORT` to change the default port of 3000.

```sh
curl "http://127.0.0.1:3000/health"
curl "http://127.0.0.1:3000/v1/apps?platform=windows&q=obs&limit=5"
curl "http://127.0.0.1:3000/v1/apps?platform=macos&sort=stars&direct=true&limit=10"
curl "http://127.0.0.1:3000/v1/apps/windows/obs"
curl "http://127.0.0.1:3000/v1/categories?platform=macos"
curl "http://127.0.0.1:3000/v1/updates?platform=macos"
curl "http://127.0.0.1:3000/v1/activity?platform=macos&limit=10"
curl "http://127.0.0.1:3000/v1/trending?platform=android&category=Media&offset=0&limit=10"
```

List endpoints return `schemaVersion`, `total`, `limit`, `offset` and `items`. Catalog results include `checkedAt`. Rankings include the observation window, metric and source. Each item is a platform listing, so filter by platform when displaying a single chart. `/v1/apps/{platform}/{icon}` serves the full per-app profile (including `related`, `alsoOn`, `release.notes`, and `release.assets` when generated), falling back to the catalog summary.

- `platform` accepts windows, macos, ios or android.
- `category` matches an exact category, ignoring ASCII case. Use URL encoding for spaces and ampersands.
- `q` searches whitespace-separated terms across name, category, description, license, label, platform, tags, language and topics. Maximum 160 UTF-8 bytes after normalization.
- `sort` accepts `az`, `za` or `stars` on `/v1/apps` (and additionally `gain` on `/v1/trending`).
- `tag` filters by tag label ignoring ASCII case (e.g. `open-source`, `free`, `paid`).
- `direct` accepts `true` or `false` to filter direct package installers vs store or download-page links.
- `limit` defaults to 20 and accepts 1 through 100. `offset` defaults to zero and accepts up to 1,000,000.

`/v1/categories`, `/v1/updates` and `/v1/activity` mirror the corresponding static v1 feeds and accept an optional `platform` filter (`limit` and `offset` also apply to `/v1/activity`). Invalid filters return HTTP 400. Missing profiles return 404. An empty search returns 200 with an empty items array. The service binds to loopback, has no write routes and needs no GitHub credentials. For public service hosting, configure TLS, request limits and access controls at a reverse proxy.

## Adding an app

Follow [the contribution guide](../CONTRIBUTING.md). Add the approved listing to its platform catalog and rebuild. Category and API membership follow the catalog automatically. A new app becomes eligible for ranking once both ends of the comparison window have observed its GitHub repository.
