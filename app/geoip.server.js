import geoip from "geoip-lite";
import { provinceFromGeo, visitorIpFromHeaders } from "./theme-prices-core.js";

const geoCache = new Map();
const GEO_TTL_MS = 30 * 60 * 1000;

function cacheKey(ip) {
  return String(ip || "");
}

export function lookupVisitorLocation(request) {
  const ip = visitorIpFromHeaders(request.headers);
  if (!ip) {
    return { reliable: false, countryCode: null, provinceCode: null };
  }

  const cached = geoCache.get(cacheKey(ip));
  if (cached && cached.expires > Date.now()) {
    return cached.value;
  }

  let lookup = null;
  try {
    lookup = geoip.lookup(ip);
  } catch {
    lookup = null;
  }

  const location = lookup?.country
    ? provinceFromGeo({
        countryCode: lookup.country,
        region: lookup.region,
        city: lookup.city,
      })
    : { countryCode: null, provinceCode: null };

  const value = {
    reliable: Boolean(location.countryCode && location.provinceCode),
    countryCode: location.countryCode,
    provinceCode: location.provinceCode,
  };

  geoCache.set(cacheKey(ip), { value, expires: Date.now() + GEO_TTL_MS });
  if (geoCache.size > 5000) {
    const first = geoCache.keys().next().value;
    geoCache.delete(first);
  }

  return value;
}
