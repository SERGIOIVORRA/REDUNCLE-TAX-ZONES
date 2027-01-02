import {
  THEME_PRICE_SETTINGS_KEY,
  THEME_PRICE_SUPPORT_KEY,
  defaultThemePriceSettings,
  normalizeThemePriceSettings,
} from "./theme-prices-core.js";
import { loadSettings } from "./tax-zones.server.js";

async function graphql(admin, query, variables) {
  const response = await admin.graphql(query, { variables });
  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((error) => error.message).join("; "));
  }
  return json.data;
}

function throwUserErrors(userErrors, action) {
  if (userErrors?.length) {
    throw new Error(`${action}: ${userErrors.map((error) => error.message).join("; ")}`);
  }
}

export async function loadThemePriceState(admin) {
  const checkout = await loadSettings(admin);
  const data = await graphql(
    admin,
    `#graphql
      query ThemePriceSettings {
        shop {
          id
          name
          email
          contactEmail
          myshopifyDomain
          themeSettings: metafield(namespace: "$app", key: "theme_price_settings") {
            jsonValue
          }
        }
      }
    `,
  );

  return {
    shopId: data.shop.id,
    shopName: data.shop.name || "",
    shopEmail: data.shop.contactEmail || data.shop.email || "",
    shopDomain: data.shop.myshopifyDomain || "",
    checkoutSettings: checkout.settings,
    themeSettings: normalizeThemePriceSettings(
      data.shop.themeSettings?.jsonValue || defaultThemePriceSettings(),
    ),
  };
}

export async function saveThemePriceSettings(admin, themeSettings) {
  const current = await loadThemePriceState(admin);
  const saved = await graphql(
    admin,
    `#graphql
      mutation SaveThemePriceSettings($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          userErrors { field message }
        }
      }
    `,
    {
      metafields: [
        {
          ownerId: current.shopId,
          namespace: "$app",
          key: THEME_PRICE_SETTINGS_KEY,
          type: "json",
          value: JSON.stringify(normalizeThemePriceSettings(themeSettings)),
        },
      ],
    },
  );
  throwUserErrors(saved.metafieldsSet?.userErrors, "No se pudieron guardar los precios del tema");
  return loadThemePriceState(admin);
}

export async function saveThemeSupportRequest(admin, requestData) {
  const current = await loadThemePriceState(admin);
  const payload = {
    shopName: String(requestData.shopName || current.shopName || "").trim(),
    email: String(requestData.email || "").trim(),
    themeName: String(requestData.themeName || "").trim(),
    exampleUrl: String(requestData.exampleUrl || "").trim(),
    description: String(requestData.description || "").trim(),
    createdAt: new Date().toISOString(),
  };

  if (!payload.shopName || !payload.email || !payload.themeName || !payload.exampleUrl || !payload.description) {
    throw new Error("Completa todos los campos de asistencia.");
  }

  const saved = await graphql(
    admin,
    `#graphql
      mutation SaveThemePriceSupport($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          userErrors { field message }
        }
      }
    `,
    {
      metafields: [
        {
          ownerId: current.shopId,
          namespace: "$app",
          key: THEME_PRICE_SUPPORT_KEY,
          type: "json",
          value: JSON.stringify(payload),
        },
      ],
    },
  );
  throwUserErrors(saved.metafieldsSet?.userErrors, "No se pudo enviar la solicitud de asistencia");
  return payload;
}

export async function loadProductTaxRates(admin, handles) {
  const unique = [...new Set((handles || []).map((handle) => String(handle || "").trim()).filter(Boolean))].slice(0, 50);
  if (!unique.length) return {};

  const query = unique.map((handle) => `handle:${handle}`).join(" OR ");
  const data = await graphql(
    admin,
    `#graphql
      query ThemeProductTaxRates($query: String!) {
        products(first: 50, query: $query) {
          nodes {
            handle
            vatRate: metafield(namespace: "$app", key: "vat_rate") {
              jsonValue
            }
            excludeTaxZone: metafield(namespace: "$app", key: "exclude_tax_zone") {
              jsonValue
            }
          }
        }
      }
    `,
    { query },
  );

  const rates = {};
  for (const product of data.products?.nodes || []) {
    const vatRate = Number(product.vatRate?.jsonValue);
    rates[product.handle] = {
      vatRate: Number.isFinite(vatRate) && vatRate > 0 ? vatRate : null,
      excluded: product.excludeTaxZone?.jsonValue === true,
    };
  }
  return rates;
}
