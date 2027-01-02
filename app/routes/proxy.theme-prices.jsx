import { authenticate } from "../shopify.server";
import { loadBilling } from "../billing.server.js";
import { lookupVisitorLocation } from "../geoip.server.js";
import { loadProductTaxRates, loadThemePriceState } from "../theme-prices.server.js";
import { findThemeZone } from "../theme-prices-core.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, max-age=60",
    },
  });
}

export const loader = async ({ request }) => {
  const { admin } = await authenticate.public.appProxy(request);
  if (!admin) {
    return json({ apply: false, reliable: false }, 401);
  }

  const url = new URL(request.url);
  const intent = url.searchParams.get("intent") || "locate";

  try {
    const billing = await loadBilling(admin);
    const state = await loadThemePriceState(admin);

    if (intent === "rates") {
      const handles = String(url.searchParams.get("handles") || "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      const rates = await loadProductTaxRates(admin, handles);
      return json({ rates, defaultVatRate: state.checkoutSettings.defaultVatRate });
    }

    if (!billing.paid || !state.themeSettings.enabled || state.checkoutSettings.pricesIncludeVat === false) {
      return json({ apply: false, reliable: false });
    }

    const location = lookupVisitorLocation(request);
    const zone = findThemeZone(state.checkoutSettings.zones, location, state.themeSettings);

    return json({
      apply: Boolean(zone),
      reliable: location.reliable === true,
      countryCode: location.countryCode,
      provinceCode: location.provinceCode,
      zoneHandle: zone?.handle || null,
    });
  } catch {
    return json({ apply: false, reliable: false });
  }
};
