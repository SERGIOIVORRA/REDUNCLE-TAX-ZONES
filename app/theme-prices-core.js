const DEFAULT_VAT_RATE = 21;

export const THEME_PRICE_SETTINGS_KEY = "theme_price_settings";
export const THEME_PRICE_SUPPORT_KEY = "theme_price_support";
export const THEME_EMBED_HANDLE = "theme-prices";
export const THEME_PROXY_SUBPATH = "reduncle-tax-zones";

export const PRICE_SELECTORS = [
  ".price-item",
  ".price-item--regular",
  ".price-item--sale",
  ".price__regular .price-item",
  ".price__sale .price-item",
  ".card__price .price-item",
  ".product__price .price-item",
  ".cart-item__price .price-item",
  ".cart-item__totals .price",
  ".totals__total-value",
  "[data-product-price]",
  "[data-price]",
  ".price .money",
  "span.money",
];

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function netFromGross(gross, rate) {
  const amount = Number(gross);
  const vatRate = Number(rate);
  if (!Number.isFinite(amount) || amount <= 0) return amount;
  if (!Number.isFinite(vatRate) || vatRate <= 0) return amount;
  return roundMoney(amount / (1 + vatRate / 100));
}

export function defaultThemePriceSettings() {
  return {
    enabled: false,
    zoneHandles: [],
  };
}

export function normalizeThemePriceSettings(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const zoneHandles = Array.isArray(source.zoneHandles)
    ? [...new Set(source.zoneHandles.map((handle) => String(handle || "").trim()).filter(Boolean))]
    : [];
  return {
    enabled: source.enabled === true,
    zoneHandles,
  };
}

export function themePriceSettingsFromForm(formData, availableHandles) {
  const allowed = new Set(availableHandles || []);
  const zoneHandles = (availableHandles || []).filter((handle) => formData.get(`theme-zone-${handle}`) === "on");
  return normalizeThemePriceSettings({
    enabled: formData.get("themeEnabled") === "on",
    zoneHandles: zoneHandles.filter((handle) => allowed.has(handle)),
  });
}

export function zoneDiscrepancies(checkoutZones, themeSettings) {
  const themeHandles = new Set(themeSettings?.zoneHandles || []);
  const checkoutEnabled = new Set(
    (checkoutZones || []).filter((zone) => zone.enabled === true).map((zone) => zone.handle),
  );
  const onlyTheme = [...themeHandles].filter((handle) => !checkoutEnabled.has(handle));
  const onlyCheckout = [...checkoutEnabled].filter((handle) => !themeHandles.has(handle));
  return { onlyTheme, onlyCheckout, hasDiscrepancy: onlyTheme.length > 0 || onlyCheckout.length > 0 };
}

function normalizeToken(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

export function provinceFromGeo({ countryCode, region, city } = {}) {
  const country = String(countryCode || "").toUpperCase();
  const regionToken = normalizeToken(region);
  const cityToken = normalizeToken(city);
  const combined = `${regionToken} ${cityToken}`.trim();

  if (country !== "ES") {
    return { countryCode: country, provinceCode: regionToken || null };
  }

  if (
    regionToken === "GC" ||
    regionToken === "TF" ||
    regionToken === "CN" ||
    /\b(LAS PALMAS|SANTA CRUZ DE TENERIFE|TENERIFE|CANARIAS|CANARY)\b/.test(combined)
  ) {
    if (regionToken === "TF" || /\b(TENERIFE|SANTA CRUZ)\b/.test(combined)) {
      return { countryCode: "ES", provinceCode: "TF" };
    }
    return { countryCode: "ES", provinceCode: "GC" };
  }

  if (regionToken === "CE" || /\bCEUTA\b/.test(combined)) {
    return { countryCode: "ES", provinceCode: "CE" };
  }

  if (regionToken === "ML" || /\bMELILLA\b/.test(combined)) {
    return { countryCode: "ES", provinceCode: "ML" };
  }

  if (regionToken === "M" || regionToken === "MD" || /\bMADRID\b/.test(combined)) {
    return { countryCode: "ES", provinceCode: "M" };
  }

  return { countryCode: "ES", provinceCode: regionToken || null };
}

export function findThemeZone(zones, location, themeSettings) {
  if (!themeSettings?.enabled || !location?.countryCode || !location?.provinceCode) {
    return null;
  }
  const selected = new Set(themeSettings.zoneHandles || []);
  return (
    (zones || []).find((zone) => {
      if (!selected.has(zone.handle)) return false;
      if (String(zone.countryCode || "ES").toUpperCase() !== String(location.countryCode).toUpperCase()) {
        return false;
      }
      const codes = (zone.provinceCodes || []).map((code) => String(code).toUpperCase());
      return codes.includes(String(location.provinceCode).toUpperCase());
    }) || null
  );
}

export function parseMoney(text) {
  const source = String(text || "");
  const match = source.match(/-?\d{1,3}(?:[.\s]\d{3})*(?:[.,]\d{2})|-?\d+(?:[.,]\d{2})|-?\d+/);
  if (!match) return null;
  const raw = match[0].replace(/\s/g, "");
  let normalized = raw;
  if (raw.includes(",") && raw.includes(".")) {
    normalized = raw.lastIndexOf(",") > raw.lastIndexOf(".")
      ? raw.replace(/\./g, "").replace(",", ".")
      : raw.replace(/,/g, "");
  } else if (raw.includes(",")) {
    normalized = raw.replace(",", ".");
  }
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) return null;
  return { amount, raw: match[0], index: match.index };
}

export function formatMoneyLike(originalText, amount) {
  const parsed = parseMoney(originalText);
  if (!parsed) return originalText;
  const decimals = parsed.raw.includes(",") || parsed.raw.includes(".") ? 2 : 0;
  const useComma = parsed.raw.includes(",");
  const formatted = amount.toFixed(decimals);
  const localized = useComma ? formatted.replace(".", ",") : formatted;
  return String(originalText).replace(parsed.raw, localized);
}

export function visitorIpFromHeaders(headers) {
  const forwarded = String(headers?.get?.("x-forwarded-for") || headers?.["x-forwarded-for"] || "")
    .split(",")[0]
    .trim();
  const realIp = String(headers?.get?.("x-real-ip") || headers?.["x-real-ip"] || "").trim();
  const candidate = forwarded || realIp;
  if (!candidate) return null;
  if (candidate === "127.0.0.1" || candidate === "::1") return null;
  return candidate.replace(/^::ffff:/, "");
}
