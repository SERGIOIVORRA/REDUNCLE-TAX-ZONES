export const FUNCTION_HANDLE = "tax-zone-discount";
export const VALIDATION_FUNCTION_HANDLE = "tax-zone-validation";
export const FUNCTION_CONFIGURATION_KEY = "function-configuration";
export const DISCOUNT_ID_KEY = "tax_zone_discount_id";
export const VALIDATION_ID_KEY = "tax_zone_validation_id";
export const DISCOUNT_TITLE = "Precio sin IVA";
export const VALIDATION_TITLE = "Direcciones de zona fiscal";
export const REQUIRED_DISCOUNT_SCOPES = ["write_discounts"];
export const REQUIRED_VALIDATION_SCOPES = ["write_validations"];

const shopLocks = new Map();

export const DEFAULT_ZONES = [
  {
    handle: "canarias",
    name: "Canarias",
    countryCode: "ES",
    postalPrefixes: ["35", "38"],
    postalCodes: [],
    provinceCodes: ["GC", "TF"],
    enabled: true,
  },
  {
    handle: "ceuta",
    name: "Ceuta",
    countryCode: "ES",
    postalPrefixes: ["51"],
    postalCodes: [],
    provinceCodes: ["CE"],
    enabled: true,
  },
  {
    handle: "melilla",
    name: "Melilla",
    countryCode: "ES",
    postalPrefixes: ["52"],
    postalCodes: [],
    provinceCodes: ["ML"],
    enabled: true,
  },
];

function defaultProvinceCodes(handle) {
  return DEFAULT_ZONES.find((zone) => zone.handle === handle)?.provinceCodes || [];
}

export function defaultSettings() {
  return {
    enabled: true,
    pricesIncludeVat: true,
    defaultVatRate: 21,
    adjustShipping: true,
    allowDifferentAddresses: false,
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
  settings.allowDifferentAddresses = formData.get("allowDifferentAddresses") === "on";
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
  const customProvinces = parseList(formData.get("customProvinces")).map((code) =>
    code.toUpperCase(),
  );

  if (customName && (customPrefixes.length || customCodes.length || customProvinces.length)) {
    settings.zones.push({
      handle: `custom-${customName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      name: customName,
      countryCode: customCountry || "ES",
      postalPrefixes: customPrefixes,
      postalCodes: customCodes,
      provinceCodes: customProvinces,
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
            provinceCodes: zone.provinceCodes || [],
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
    allowDifferentAddresses: settings.allowDifferentAddresses === true,
    zones: settings.zones.map((zone) => ({
      name: zone.name,
      countryCode: zone.countryCode,
      postalPrefixes: zone.postalPrefixes,
      postalCodes: zone.postalCodes,
      provinceCodes: zone.provinceCodes || defaultProvinceCodes(zone.handle),
      enabled: zone.enabled,
    })),
  };
}

async function graphql(admin, query, variables, { optional = false } = {}) {
  const response = await admin.graphql(query, { variables });
  const json = await response.json();
  if (json.errors?.length) {
    if (optional) {
      return { data: json.data || null, errors: json.errors };
    }
    throw new Error(json.errors.map((error) => error.message).join("; "));
  }
  return optional ? { data: json.data, errors: [] } : json.data;
}

function metafieldValue(...fields) {
  for (const field of fields) {
    if (field?.value) return field.value;
    if (field?.jsonValue) return field.jsonValue;
  }
  return null;
}

export function grantedScopeHandles(installation) {
  return (installation?.accessScopes || []).map((scope) => scope.handle);
}

export function hasScopes(granted, required) {
  return required.every((scope) => granted.includes(scope));
}

async function withShopLock(shopId, work) {
  const previous = shopLocks.get(shopId) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  shopLocks.set(shopId, current);
  await previous;
  try {
    return await work();
  } finally {
    release();
    if (shopLocks.get(shopId) === current) {
      shopLocks.delete(shopId);
    }
  }
}

async function loadMetaobjects(admin) {
  const withProvinces = await graphql(
    admin,
    `#graphql
      query TaxZoneMetaobjects {
        metaobjects(type: "$app:tax_zone", first: 50) {
          nodes {
            handle
            name: field(key: "name") { value }
            countryCode: field(key: "country_code") { value }
            postalPrefixes: field(key: "postal_prefixes") { jsonValue }
            postalCodes: field(key: "postal_codes") { jsonValue }
            provinceCodes: field(key: "province_codes") { jsonValue }
            enabled: field(key: "enabled") { jsonValue }
          }
        }
      }
    `,
    undefined,
    { optional: true },
  );

  if (!withProvinces.errors.length) {
    return withProvinces.data?.metaobjects?.nodes || [];
  }

  const fallback = await graphql(
    admin,
    `#graphql
      query TaxZoneMetaobjectsFallback {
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

  return fallback.metaobjects?.nodes || [];
}

export async function loadSettings(admin) {
  const data = await graphql(
    admin,
    `#graphql
      query TaxZoneSettings {
        shop {
          id
          discountIdApp: metafield(namespace: "$app", key: "tax_zone_discount_id") {
            value
          }
          discountIdLegacy: metafield(key: "tax_zone_discount_id") {
            value
          }
          validationIdApp: metafield(namespace: "$app", key: "tax_zone_validation_id") {
            value
          }
          validationIdLegacy: metafield(key: "tax_zone_validation_id") {
            value
          }
          settingsApp: metafield(namespace: "$app", key: "tax_zone_settings") {
            jsonValue
          }
          settingsLegacy: metafield(key: "tax_zone_settings") {
            jsonValue
          }
        }
        currentAppInstallation {
          accessScopes { handle }
        }
      }
    `,
  );

  const stored = metafieldValue(data.shop?.settingsApp, data.shop?.settingsLegacy);
  const settings = stored && typeof stored === "object" ? { ...defaultSettings(), ...stored } : defaultSettings();
  const metaobjects = await loadMetaobjects(admin);

  if (metaobjects.length) {
    settings.zones = metaobjects.map((node) => ({
      handle: node.handle,
      name: node.name?.value || node.handle,
      countryCode: node.countryCode?.value || "ES",
      postalPrefixes: Array.isArray(node.postalPrefixes?.jsonValue)
        ? node.postalPrefixes.jsonValue
        : [],
      postalCodes: Array.isArray(node.postalCodes?.jsonValue)
        ? node.postalCodes.jsonValue
        : [],
      provinceCodes: Array.isArray(node.provinceCodes?.jsonValue) && node.provinceCodes.jsonValue.length
        ? node.provinceCodes.jsonValue
        : defaultProvinceCodes(node.handle),
      enabled: node.enabled?.jsonValue !== false,
    }));
  }

  return {
    shopId: data.shop.id,
    discountId: metafieldValue(data.shop.discountIdApp, data.shop.discountIdLegacy),
    validationId: metafieldValue(data.shop.validationIdApp, data.shop.validationIdLegacy),
    grantedScopes: grantedScopeHandles(data.currentAppInstallation),
    settings,
  };
}

async function findExistingDiscountId(admin, storedDiscountId) {
  if (storedDiscountId) return storedDiscountId;

  const data = await graphql(
    admin,
    `#graphql
      query ExistingTaxZoneDiscount {
        discountNodes(first: 50, query: "title:'Precio sin IVA'") {
          nodes {
            id
            discount {
              ... on DiscountAutomaticApp {
                title
                discountId
                status
              }
            }
          }
        }
      }
    `,
  );

  const match = (data.discountNodes?.nodes || []).find(
    (node) => node.discount?.title === DISCOUNT_TITLE && node.discount?.discountId,
  );
  return match?.discount?.discountId || match?.id || null;
}

async function findExistingValidationId(admin, storedValidationId) {
  if (storedValidationId) return storedValidationId;

  const result = await graphql(
    admin,
    `#graphql
      query ExistingTaxZoneValidations {
        validations(first: 25) {
          nodes {
            id
            title
            enabled
            blockOnFailure
          }
        }
      }
    `,
    undefined,
    { optional: true },
  );

  if (result.errors.length) return null;
  const match = (result.data?.validations?.nodes || []).find(
    (node) => node.title === VALIDATION_TITLE,
  );
  return match?.id || null;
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
          province_codes: JSON.stringify(zone.provinceCodes || defaultProvinceCodes(zone.handle)),
          enabled: zone.enabled ? "true" : "false",
        },
      },
    );
  }
}

async function ensureDiscount(admin, existingDiscountId, configuration) {
  const discountId = await findExistingDiscountId(admin, existingDiscountId);

  if (discountId) {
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
        id: discountId,
        discount: {
          title: DISCOUNT_TITLE,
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

    return discountId;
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
        title: DISCOUNT_TITLE,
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

async function ensureValidation(admin, existingValidationId, configuration) {
  const metafields = [
    {
      namespace: "$app",
      key: FUNCTION_CONFIGURATION_KEY,
      type: "json",
      value: JSON.stringify(configuration),
    },
  ];
  const validationId = await findExistingValidationId(admin, existingValidationId);

  if (validationId) {
    const updated = await graphql(
      admin,
      `#graphql
        mutation UpdateTaxZoneValidation($id: ID!, $validation: ValidationUpdateInput!) {
          validationUpdate(id: $id, validation: $validation) {
            validation { id }
            userErrors { field message }
          }
        }
      `,
      {
        id: validationId,
        validation: {
          title: VALIDATION_TITLE,
          enable: true,
          blockOnFailure: false,
          metafields,
        },
      },
    );

    const errors = updated.validationUpdate?.userErrors || [];
    if (!errors.length && updated.validationUpdate?.validation?.id) {
      return updated.validationUpdate.validation.id;
    }

    return validationId;
  }

  const created = await graphql(
    admin,
    `#graphql
      mutation CreateTaxZoneValidation($validation: ValidationCreateInput!) {
        validationCreate(validation: $validation) {
          validation { id }
          userErrors { field message }
        }
      }
    `,
    {
      validation: {
        title: VALIDATION_TITLE,
        functionHandle: VALIDATION_FUNCTION_HANDLE,
        enable: true,
        blockOnFailure: false,
        metafields,
      },
    },
  );

  const errors = created.validationCreate?.userErrors || [];
  if (errors.length) {
    throw new Error(errors.map((error) => error.message).join("; "));
  }

  return created.validationCreate.validation.id;
}

export async function saveSettings(admin, settings) {
  const current = await loadSettings(admin);
  const configuration = toFunctionConfiguration(settings);
  const canManageDiscounts = hasScopes(current.grantedScopes, REQUIRED_DISCOUNT_SCOPES);
  const canManageValidations = hasScopes(current.grantedScopes, REQUIRED_VALIDATION_SCOPES);

  await saveZones(admin, settings.zones);

  let discountId = current.discountId;
  if (canManageDiscounts) {
    discountId = await ensureDiscount(admin, current.discountId, configuration);
  }

  let validationId = current.validationId;
  if (canManageValidations) {
    validationId = await ensureValidation(admin, current.validationId, configuration);
  }

  const metafields = [
    {
      ownerId: current.shopId,
      namespace: "$app",
      key: "tax_zone_settings",
      type: "json",
      value: JSON.stringify(settings),
    },
  ];

  if (discountId) {
    metafields.push({
      ownerId: current.shopId,
      namespace: "$app",
      key: DISCOUNT_ID_KEY,
      type: "single_line_text_field",
      value: discountId,
    });
  }

  if (validationId) {
    metafields.push({
      ownerId: current.shopId,
      namespace: "$app",
      key: VALIDATION_ID_KEY,
      type: "single_line_text_field",
      value: validationId,
    });
  }

  await graphql(
    admin,
    `#graphql
      mutation SaveTaxZoneSettings($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          userErrors { field message }
        }
      }
    `,
    { metafields },
  );

  return {
    discountId,
    validationId,
    settings,
    grantedScopes: current.grantedScopes,
    missingScopes: !canManageDiscounts || !canManageValidations,
  };
}

export async function ensureTaxZonesReady(admin) {
  const current = await loadSettings(admin);
  return withShopLock(current.shopId, async () => {
    const latest = await loadSettings(admin);
    const canManageDiscounts = hasScopes(latest.grantedScopes, REQUIRED_DISCOUNT_SCOPES);
    const canManageValidations = hasScopes(latest.grantedScopes, REQUIRED_VALIDATION_SCOPES);
    const discountId = canManageDiscounts
      ? await findExistingDiscountId(admin, latest.discountId)
      : latest.discountId;
    const validationId = canManageValidations
      ? await findExistingValidationId(admin, latest.validationId)
      : latest.validationId;

    if (
      discountId &&
      validationId &&
      latest.settings?.zones?.length &&
      canManageDiscounts &&
      canManageValidations
    ) {
      return saveSettings(admin, latest.settings);
    }

    if (!canManageDiscounts || !canManageValidations) {
      return {
        ...latest,
        discountId,
        validationId,
        missingScopes: true,
      };
    }

    return saveSettings(admin, latest.settings || defaultSettings());
  });
}
