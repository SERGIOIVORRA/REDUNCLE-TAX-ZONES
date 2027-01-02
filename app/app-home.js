export function appHomePath(search = "") {
  const query = String(search || "").replace(/^\?/, "");
  return query ? `/app?${query}` : "/app";
}

export function shouldOpenEmbeddedAppHome(request) {
  const url = new URL(request.url);
  const params = url.searchParams;
  if (
    params.get("shop") ||
    params.get("host") ||
    params.get("embedded") === "1" ||
    params.get("id_token") ||
    params.get("hmac") ||
    params.get("session")
  ) {
    return true;
  }

  const dest = String(request.headers.get("sec-fetch-dest") || "").toLowerCase();
  if (dest === "iframe") return true;

  const referer = String(request.headers.get("referer") || "");
  return /https:\/\/admin\.shopify\.com\//i.test(referer);
}
