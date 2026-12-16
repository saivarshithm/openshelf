use axum::{
    extract::{rejection::QueryRejection, Path, Query, State},
    http::StatusCode,
    routing::get,
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{sync::Arc, time::Duration};
use tower_http::{limit::RequestBodyLimitLayer, timeout::TimeoutLayer};

struct Catalog {
    apps: Vec<Value>,
    trends: Vec<Value>,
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
    limit: Option<usize>,
    offset: Option<usize>,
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
    if f.platform
        .as_ref()
        .is_some_and(|s| !matches!(s.as_str(), "windows" | "macos" | "ios" | "android"))
    {
        return Err(bad("Unknown platform"));
    }
    let q = f.q.unwrap_or_default().trim().to_lowercase();
    if q.len() > 160 || f.category.as_ref().is_some_and(|s| s.len() > 100) {
        return Err(bad("Search or category too long"));
    }
    let rows = if trending { &db.trends } else { &db.apps };
    let mut hits = Vec::new();
    let mut count = 0;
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
        if !q.is_empty()
            && !["name", "category", "description"].iter().any(|key| {
                row[*key]
                    .as_str()
                    .is_some_and(|s| s.to_lowercase().contains(&q))
            })
        {
            continue;
        }
        if count >= offset && hits.len() < limit {
            hits.push(row);
        }
        count += 1;
    }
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
    db.apps
        .iter()
        .find(|a| a["platform"] == platform && a["icon"] == icon)
        .cloned()
        .map(Json)
        .ok_or((StatusCode::NOT_FOUND, Json(json!({"error":"Unknown app"}))))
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
    Ok(Catalog {
        apps,
        trends: rows,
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
            ("/v1/apps/windows/obs", 200),
            ("/v1/apps/ios/no-such-app", 404),
            ("/v1/apps?limit=101", 400),
            ("/v1/apps?offset=-1", 400),
            ("/v1/trending?platform=ios", 200),
            ("/v1/trending?platform=bad", 400),
        ] {
            let response = app
                .clone()
                .oneshot(axum::http::Request::get(url).body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(response.status(), status);
            let body: Value =
                serde_json::from_slice(&to_bytes(response.into_body(), 2_000_000).await.unwrap())
                    .unwrap();
            if url.contains("limit=1&") {
                assert_eq!(body["items"].as_array().unwrap().len(), 1);
            }
            if url.contains("platform=ios") {
                assert!(body["items"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .all(|x| x["platform"] == "ios"));
            }
        }
    }
}
