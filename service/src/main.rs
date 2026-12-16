use axum::{
    extract::{rejection::QueryRejection, Path, Query, State},
    http::StatusCode,
    routing::get,
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{collections::HashMap, sync::Arc, time::Duration};
use tower_http::{limit::RequestBodyLimitLayer, timeout::TimeoutLayer};

struct Catalog {
    apps: Vec<Value>,
    details: HashMap<(String, String), Value>,
    trends: Vec<Value>,
    categories: Vec<Value>,
    updates: Value,
    releases: Vec<Value>,
    checked: Value,
    from: Value,
    to: Value,
}
type Shared = Arc<Catalog>;
type Failure = (StatusCode, Json<Value>);
fn bad(message: &str) -> Failure {
    (StatusCode::BAD_REQUEST, Json(json!({"error":message})))
}

#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct Filters {
    platform: Option<String>,
    category: Option<String>,
    q: Option<String>,
    sort: Option<String>,
    tag: Option<String>,
    direct: Option<bool>,
    limit: Option<usize>,
    offset: Option<usize>,
}

#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct FeedFilters {
    platform: Option<String>,
    limit: Option<usize>,
    offset: Option<usize>,
}

fn valid_platform(s: &str) -> bool {
    matches!(s, "windows" | "macos" | "ios" | "android")
}

fn is_direct_label(label: &str) -> bool {
    !matches!(label, "App Store" | "Google Play" | "Get app")
}

fn row_matches_word(row: &Value, word: &str) -> bool {
    for key in ["name", "category", "description", "license", "label", "platform"] {
        if row[key]
            .as_str()
            .is_some_and(|s| s.to_lowercase().contains(word))
        {
            return true;
        }
    }
    if row["tags"]
        .as_array()
        .is_some_and(|arr| arr.iter().any(|v| v.as_str().is_some_and(|s| s.to_lowercase().contains(word))))
    {
        return true;
    }
    if row["repository"]["language"]
        .as_str()
        .is_some_and(|s| s.to_lowercase().contains(word))
    {
        return true;
    }
    if row["repository"]["topics"]
        .as_array()
        .is_some_and(|arr| arr.iter().any(|v| v.as_str().is_some_and(|s| s.to_lowercase().contains(word))))
    {
        return true;
    }
    false
}

fn page(
    db: &Catalog,
    filters: Result<Query<Filters>, QueryRejection>,
    trending: bool,
) -> Result<Json<Value>, Failure> {
    let Query(f) = filters.map_err(|_| bad("Invalid query parameters"))?;
    let limit = f.limit.unwrap_or(20);
    let offset = f.offset.unwrap_or(0);
    if !(1..=100).contains(&limit) || offset > 1_000_000 {
        return Err(bad("Use limit 1–100 and offset 0–1000000"));
    }
    if f.platform.as_ref().is_some_and(|s| !valid_platform(s)) {
        return Err(bad("Unknown platform"));
    }
    if let Some(sort) = f.sort.as_deref() {
        let allowed = if trending {
            matches!(sort, "gain" | "stars" | "az" | "za")
        } else {
            matches!(sort, "az" | "za" | "stars")
        };
        if !allowed {
            return Err(bad("Invalid sort option"));
        }
    }
    let q = f.q.unwrap_or_default().trim().to_lowercase();
    if q.len() > 160 || f.category.as_ref().is_some_and(|s| s.len() > 100) {
        return Err(bad("Search or category too long"));
    }
    let tag_filter = f
        .tag
        .as_deref()
        .map(|s| s.trim().to_lowercase().replace('-', " "));
    if tag_filter.as_ref().is_some_and(|s| s.len() > 40) {
        return Err(bad("Tag filter too long"));
    }
    let words: Vec<&str> = q.split_whitespace().collect();
    let rows = if trending { &db.trends } else { &db.apps };
    let mut matched: Vec<&Value> = Vec::new();
    for row in rows {
        if f.platform
            .as_ref()
            .is_some_and(|v| row["platform"] != v.as_str())
        {
            continue;
        }
        if f.category.as_ref().is_some_and(|v| {
            !row["category"]
                .as_str()
                .unwrap_or("")
                .eq_ignore_ascii_case(v)
        }) {
            continue;
        }
        if let Some(ref wanted_tag) = tag_filter {
            let has_tag = row["tags"].as_array().is_some_and(|arr| {
                arr.iter()
                    .any(|t| t.as_str().is_some_and(|s| s.to_lowercase() == *wanted_tag))
            });
            if !has_tag {
                continue;
            }
        }
        if let Some(want_direct) = f.direct {
            let is_direct = row["label"].as_str().is_some_and(is_direct_label);
            if is_direct != want_direct {
                continue;
            }
        }
        if !words.is_empty() && !words.iter().all(|w| row_matches_word(row, w)) {
            continue;
        }
        matched.push(row);
    }

    if let Some(sort) = f.sort.as_deref() {
        match sort {
            "az" => matched.sort_by(|a, b| {
                a["name"]
                    .as_str()
                    .unwrap_or("")
                    .to_lowercase()
                    .cmp(&b["name"].as_str().unwrap_or("").to_lowercase())
            }),
            "za" => matched.sort_by(|a, b| {
                b["name"]
                    .as_str()
                    .unwrap_or("")
                    .to_lowercase()
                    .cmp(&a["name"].as_str().unwrap_or("").to_lowercase())
            }),
            "stars" => matched.sort_by_key(|row| {
                let s = if trending {
                    row["stars"].as_i64()
                } else {
                    row["repository"]["stars"].as_i64()
                };
                std::cmp::Reverse(s.unwrap_or(-1))
            }),
            "gain" => matched.sort_by_key(|row| std::cmp::Reverse(row["gain"].as_u64().unwrap_or(0))),
            _ => {}
        }
    }

    let count = matched.len();
    let hits: Vec<&Value> = matched.into_iter().skip(offset).take(limit).collect();
    let mut response =
        json!({"schemaVersion":1,"total":count,"limit":limit,"offset":offset,"items":hits});
    if trending {
        response["from"] = db.from.clone();
        response["to"] = db.to.clone();
        response["source"] = json!("GitHub API");
        response["metric"] = json!("netStars");
    } else {
        response["checkedAt"] = db.checked.clone();
    }
    Ok(Json(response))
}

async fn detail(
    State(db): State<Shared>,
    Path((platform, icon)): Path<(String, String)>,
) -> Result<Json<Value>, Failure> {
    if let Some(item) = db.details.get(&(platform.clone(), icon.clone())) {
        return Ok(Json(item.clone()));
    }
    db.apps
        .iter()
        .find(|a| a["platform"] == platform && a["icon"] == icon)
        .cloned()
        .map(Json)
        .ok_or((StatusCode::NOT_FOUND, Json(json!({"error":"Unknown app"}))))
}

async fn categories(
    State(db): State<Shared>,
    filters: Result<Query<FeedFilters>, QueryRejection>,
) -> Result<Json<Value>, Failure> {
    let Query(f) = filters.map_err(|_| bad("Invalid query parameters"))?;
    if f.platform.as_ref().is_some_and(|s| !valid_platform(s)) {
        return Err(bad("Unknown platform"));
    }
    let items: Vec<Value> = db
        .categories
        .iter()
        .filter(|c| match f.platform.as_deref() {
            Some(os) => c["platforms"][os].as_u64().unwrap_or(0) > 0,
            None => true,
        })
        .cloned()
        .collect();
    Ok(Json(json!({
        "schemaVersion": 1,
        "checkedAt": db.checked,
        "total": items.len(),
        "items": items
    })))
}

async fn updates(
    State(db): State<Shared>,
    filters: Result<Query<FeedFilters>, QueryRejection>,
) -> Result<Json<Value>, Failure> {
    let Query(f) = filters.map_err(|_| bad("Invalid query parameters"))?;
    if f.platform.as_ref().is_some_and(|s| !valid_platform(s)) {
        return Err(bad("Unknown platform"));
    }
    let filter_bucket = |key: &str| -> Vec<Value> {
        db.updates[key]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter(|item| match f.platform.as_deref() {
                        Some(os) => item["platform"] == os,
                        None => true,
                    })
                    .cloned()
                    .collect()
            })
            .unwrap_or_default()
    };
    let outdated = filter_bucket("outdated");
    let broken = filter_bucket("broken");
    let blocked = filter_bucket("blocked");
    let unchecked = filter_bucket("unchecked");
    Ok(Json(json!({
        "schemaVersion": 1,
        "checkedAt": db.checked,
        "counts": {
            "outdated": outdated.len(),
            "broken": broken.len(),
            "blocked": blocked.len(),
            "unchecked": unchecked.len()
        },
        "outdated": outdated,
        "broken": broken,
        "blocked": blocked,
        "unchecked": unchecked
    })))
}

async fn activity(
    State(db): State<Shared>,
    filters: Result<Query<FeedFilters>, QueryRejection>,
) -> Result<Json<Value>, Failure> {
    let Query(f) = filters.map_err(|_| bad("Invalid query parameters"))?;
    let limit = f.limit.unwrap_or(20);
    let offset = f.offset.unwrap_or(0);
    if !(1..=100).contains(&limit) || offset > 1_000_000 {
        return Err(bad("Use limit 1–100 and offset 0–1000000"));
    }
    if f.platform.as_ref().is_some_and(|s| !valid_platform(s)) {
        return Err(bad("Unknown platform"));
    }
    let matched: Vec<&Value> = db
        .releases
        .iter()
        .filter(|r| match f.platform.as_deref() {
            Some(os) => r["platform"] == os,
            None => true,
        })
        .collect();
    let total = matched.len();
    let items: Vec<&Value> = matched.into_iter().skip(offset).take(limit).collect();
    Ok(Json(json!({
        "schemaVersion": 1,
        "checkedAt": db.checked,
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": items
    })))
}

fn routes(db: Catalog) -> Router {
    Router::new()
        .route("/health", get(|| async { Json(json!({"status":"ok"})) }))
        .route(
            "/v1/apps",
            get(|State(db): State<Shared>, filters| async move { page(&db, filters, false) }),
        )
        .route(
            "/v1/trending",
            get(|State(db): State<Shared>, filters| async move { page(&db, filters, true) }),
        )
        .route("/v1/categories", get(categories))
        .route("/v1/updates", get(updates))
        .route("/v1/activity", get(activity))
        .route("/v1/apps/{platform}/{icon}", get(detail))
        .fallback(|| async {
            (
                StatusCode::NOT_FOUND,
                Json(json!({"error":"Unknown route"})),
            )
        })
        .layer(RequestBodyLimitLayer::new(8192))
        .layer(TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            Duration::from_secs(5),
        ))
        .with_state(Arc::new(db))
}

fn load_optional(path: std::path::PathBuf) -> Option<Value> {
    std::fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
}

fn load(dir: &std::path::Path) -> Result<Catalog, Box<dyn std::error::Error>> {
    let mut cat: Value = serde_json::from_slice(&std::fs::read(dir.join("catalog.json"))?)?;
    let trends: Value = serde_json::from_slice(&std::fs::read(dir.join("trending.json"))?)?;
    if cat["schemaVersion"] != 1 || trends["schemaVersion"] != 1 {
        return Err("Unsupported catalog schema".into());
    }
    let apps: Vec<Value> = serde_json::from_value(cat["apps"].take())?;
    if apps.is_empty() {
        return Err("Empty catalog".into());
    }
    let mut details = HashMap::new();
    for app in &apps {
        if let (Some(os), Some(icon)) = (app["platform"].as_str(), app["icon"].as_str()) {
            let detail_path = dir.join("apps").join(os).join(format!("{icon}.json"));
            if let Some(detail_json) = load_optional(detail_path) {
                details.insert((os.to_string(), icon.to_string()), detail_json);
            }
        }
    }
    let mut rows = Vec::new();
    for (os, group) in trends["platforms"].as_object().ok_or("Missing platforms")? {
        for item in group.as_array().ok_or("Invalid platform")? {
            let mut row = item.clone();
            if !row.is_object() || row["gain"].as_u64().unwrap_or(0) == 0 {
                return Err("Invalid gain".into());
            }
            row["platform"] = json!(os);
            rows.push(row);
        }
    }
    rows.sort_by_key(|a| std::cmp::Reverse(a["gain"].as_u64()));
    let categories = load_optional(dir.join("categories.json"))
        .and_then(|v| v["categories"].as_array().cloned())
        .unwrap_or_default();
    let updates = load_optional(dir.join("updates.json")).unwrap_or_else(|| json!({}));
    let releases = load_optional(dir.join("activity.json"))
        .and_then(|v| v["releases"].as_array().cloned())
        .unwrap_or_default();
    Ok(Catalog {
        apps,
        details,
        trends: rows,
        categories,
        updates,
        releases,
        checked: cat["checkedAt"].take(),
        from: trends["from"].clone(),
        to: trends["to"].clone(),
    })
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let dir = std::env::var("OPENSHELF_DATA").unwrap_or_else(|_| "site/api/v1".into());
    let db = load(std::path::Path::new(&dir))?;
    let port = std::env::var("PORT")
        .unwrap_or_else(|_| "3000".into())
        .parse::<u16>()?;
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await?;
    println!("OpenShelf http://{}", listener.local_addr()?);
    axum::serve(listener, routes(db))
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{to_bytes, Body};
    use tower::ServiceExt;
    #[tokio::test]
    async fn api() {
        let db =
            load(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../site/api/v1")).unwrap();
        let app = routes(db);
        for (url, status) in [
            ("/health", 200),
            ("/v1/apps?platform=windows&limit=1&q=obs", 200),
            ("/v1/apps?platform=macos&q=mit&sort=stars", 200),
            ("/v1/apps?platform=macos&tag=open-source&direct=true", 200),
            ("/v1/apps/windows/obs", 200),
            ("/v1/apps/ios/no-such-app", 404),
            ("/v1/apps?limit=101", 400),
            ("/v1/apps?offset=-1", 400),
            ("/v1/apps?sort=invalid", 400),
            ("/v1/categories?platform=macos", 200),
            ("/v1/categories?platform=bad", 400),
            ("/v1/updates?platform=windows", 200),
            ("/v1/activity?platform=macos&limit=5", 200),
            ("/v1/trending?platform=ios", 200),
            ("/v1/trending?platform=bad", 400),
        ] {
            let response = app
                .clone()
                .oneshot(axum::http::Request::get(url).body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(response.status(), status, "url {url}");
            let body: Value =
                serde_json::from_slice(&to_bytes(response.into_body(), 2_000_000).await.unwrap())
                    .unwrap();
            if url.contains("limit=1&") {
                assert_eq!(body["items"].as_array().unwrap().len(), 1);
            }
            if url == "/v1/apps/windows/obs" {
                assert!(body["related"].is_array());
                assert!(body["release"]["assets"].is_array());
            }
            if url.contains("/v1/trending?platform=ios") {
                assert!(body["items"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .all(|x| x["platform"] == "ios"));
            }
        }
    }
}
