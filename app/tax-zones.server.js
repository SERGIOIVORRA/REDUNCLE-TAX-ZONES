export const FUNCTION_HANDLE = "tax-zone-discount";
export const FUNCTION_CONFIGURATION_KEY = "function-configuration";
export const DISCOUNT_ID_KEY = "tax_zone_discount_id";

export const DEFAULT_ZONES = [
  {
    handle: "canarias",
    name: "Canarias",
    countryCode: "ES",
    postalPrefixes: ["35", "38"],
    postalCodes: [],
    enabled: true,
  },
  {
    handle: "ceuta",
    name: "Ceuta",
    countryCode: "ES",
    postalPrefixes: ["51"],
    postalCodes: [],
    enabled: true,
  },
  {
    handle: "melilla",
    name: "Melilla",
    countryCode: "ES",
    postalPrefixes: ["52"],
    postalCodes: [],
    enabled: true,
  },
];

export function defaultSettings() {
  return {
    enabled: true,
    pricesIncludeVat: true,
    defaultVatRate: 21,
    adjustShipping: true,
    zones: DEFAULT_ZONES.map((zone) => ({ ...zone })),
  };
}

export function parseList(value) {
  return String(value || "")
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function settingsFromForm(formData) {
  const settings = defaultSettings();
  settings.enabled = formData.get("enabled") === "on";
  settings.pricesIncludeVat = formData.get("pricesIncludeVat") === "on";
  settings.adjustShipping = formData.get("adjustShipping") === "on";
  settings.defaultVatRate = Number(formData.get("defaultVatRate") || 21);

  settings.zones = settings.zones.map((zone) => ({
    ...zone,
    enabled: formData.get(`zone-${zone.handle}`) === "on",
  }));

  const customName = String(formData.get("customName") || "").trim();
  const customCountry = String(formData.get("customCountry") || "ES")
    .trim()
    .toUpperCase();
  const customPrefixes = parseList(formData.get("customPrefixes"));
  const customCodes = parseList(formData.get("customCodes"));

  if (customName && (customPrefixes.length || customCodes.length)) {
    settings.zones.push({
      handle: `custom-${customName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      name: customName,
      countryCode: customCountry || "ES",
      postalPrefixes: customPrefixes,
      postalCodes: customCodes,
      enabled: true,
    });
  }

  const extraZones = String(formData.get("savedCustomZones") || "");
  if (extraZones) {
    try {
      const parsed = JSON.parse(extraZones);
      if (Array.isArray(parsed)) {
        for (const zone of parsed) {
          if (!zone?.handle || settings.zones.some((item) => item.handle === zone.handle)) {
            continue;
          }
          settings.zones.push({
            handle: zone.handle,
            name: zone.name,
            countryCode: zone.countryCode || "ES",
            postalPrefixes: zone.postalPrefixes || [],
            postalCodes: zone.postalCodes || [],
            enabled: formData.get(`zone-${zone.handle}`) === "on",
          });
        }
      }
    } catch {
      // Ignore malformed saved custom zones and keep defaults.
    }
  }

  return settings;
}

export function toFunctionConfiguration(settings) {
  return {
    enabled: settings.enabled,
    pricesIncludeVat: settings.pricesIncludeVat,
    defaultVatRate: settings.defaultVatRate,
    adjustShipping: settings.adjustShipping,
    zones: settings.zones.map((zone) => ({
      name: zone.name,
      countryCode: zone.countryCode,
      postalPrefixes: zone.postalPrefixes,
      postalCodes: zone.postalCodes,
      enabled: zone.enabled,
    })),
  };
}

async function graphql(admin, query, variables) {
  const response = await admin.graphql(query, { variables });
  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((error) => error.message).join("; "));
  }
  return json.data;
}

export async function loadSettings(admin) {
  const data = await graphql(
    admin,
    `#graphql
      query TaxZoneSettings {
        shop {
          id
          discountId: metafield(key: "tax_zone_discount_id") {
            value
          }
          settings: metafield(key: "tax_zone_settings") {
            jsonValue
          }
        }
        metaobjects(type: "$app:tax_zone", first: 50) {
          nodes {
            handle
            name: field(key: "name") { value }
            countryCode: field(key: "country_code") { value }
            postalPrefixes: field(key: "postal_prefixes") { jsonValue }
            postalCodes: field(key: "postal_codes") { jsonValue }
            enabled: field(key: "enabled") { jsonValue }
          }
        }
      }
    `,
  );

  const stored = data.shop?.settings?.jsonValue;
  const settings = stored && typeof stored === "object" ? { ...defaultSettings(), ...stored } : defaultSettings();

  if (Array.isArray(data.metaobjects?.nodes) && data.metaobjects.nodes.length) {
    settings.zones = data.metaobjects.nodes.map((node) => ({
      handle: node.handle,
      name: node.name?.value || node.handle,
      countryCode: node.countryCode?.value || "ES",
      postalPrefixes: Array.isArray(node.postalPrefixes?.jsonValue)
        ? node.postalPrefixes.jsonValue
        : [],
      postalCodes: Array.isArray(node.postalCodes?.jsonValue)
        ? node.postalCodes.jsonValue
        : [],
      enabled: node.enabled?.jsonValue !== false,
    }));
  }

  return {
    shopId: data.shop.id,
    discountId: data.shop.discountId?.value || null,
    settings,
  };
}

async function saveZones(admin, zones) {
  for (const zone of zones) {
    await graphql(
      admin,
      `#graphql
        mutation UpsertTaxZone($handle: MetaobjectHandleInput!, $values: JSON!) {
          metaobjectUpsert(handle: $handle, values: $values) {
            metaobject { id handle }
            userErrors { field message }
          }
        }
      `,
      {
        handle: { type: "$app:tax_zone", handle: zone.handle },
        values: {
          name: zone.name,
          country_code: zone.countryCode,
          postal_prefixes: JSON.stringify(zone.postalPrefixes || []),
          postal_codes: JSON.stringify(zone.postalCodes || []),
          enabled: zone.enabled ? "true" : "false",
        },
      },
    );
  }
}

async function ensureDiscount(admin, existingDiscountId, configuration) {
  if (existingDiscountId) {
    const updated = await graphql(
      admin,
      `#graphql
        mutation UpdateTaxZoneDiscount($id: ID!, $discount: DiscountAutomaticAppInput!) {
          discountAutomaticAppUpdate(id: $id, automaticAppDiscount: $discount) {
            automaticAppDiscount { discountId }
            userErrors { field message }
          }
        }
      `,
      {
        id: existingDiscountId,
        discount: {
          title: "Precio sin IVA",
          metafields: [
            {
              namespace: "$app",
              key: FUNCTION_CONFIGURATION_KEY,
              type: "json",
              value: JSON.stringify(configuration),
            },
          ],
        },
      },
    );

    const errors = updated.discountAutomaticAppUpdate?.userErrors || [];
    if (!errors.length && updated.discountAutomaticAppUpdate?.automaticAppDiscount?.discountId) {
      return updated.discountAutomaticAppUpdate.automaticAppDiscount.discountId;
    }
  }

  const created = await graphql(
    admin,
    `#graphql
      mutation CreateTaxZoneDiscount($discount: DiscountAutomaticAppInput!) {
        discountAutomaticAppCreate(automaticAppDiscount: $discount) {
          automaticAppDiscount { discountId }
          userErrors { field message }
        }
      }
    `,
    {
      discount: {
        title: "Precio sin IVA",
        functionHandle: FUNCTION_HANDLE,
        startsAt: new Date().toISOString(),
        discountClasses: ["PRODUCT", "SHIPPING"],
        combinesWith: {
          orderDiscounts: true,
          productDiscounts: true,
          shippingDiscounts: true,
        },
        metafields: [
          {
            namespace: "$app",
            key: FUNCTION_CONFIGURATION_KEY,
            type: "json",
            value: JSON.stringify(configuration),
          },
        ],
      },
    },
  );

  const errors = created.discountAutomaticAppCreate?.userErrors || [];
  if (errors.length) {
    throw new Error(errors.map((error) => error.message).join("; "));
  }

  return created.discountAutomaticAppCreate.automaticAppDiscount.discountId;
}

export async function saveSettings(admin, settings) {
  const current = await loadSettings(admin);
  const configuration = toFunctionConfiguration(settings);

  await saveZones(admin, settings.zones);
  const discountId = await ensureDiscount(admin, current.discountId, configuration);

  await graphql(
    admin,
    `#graphql
      mutation SaveTaxZoneSettings($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          userErrors { field message }
        }
      }
    `,
    {
      metafields: [
        {
          ownerId: current.shopId,
          key: DISCOUNT_ID_KEY,
          type: "single_line_text_field",
          value: discountId,
        },
        {
          ownerId: current.shopId,
          key: "tax_zone_settings",
          type: "json",
          value: JSON.stringify(settings),
        },
      ],
    },
  );

  return { discountId, settings };
}

export async function ensureTaxZonesReady(admin) {
  const current = await loadSettings(admin);
  if (current.discountId && current.settings?.zones?.length) {
    return current;
  }
  return saveSettings(admin, current.settings || defaultSettings());
}
