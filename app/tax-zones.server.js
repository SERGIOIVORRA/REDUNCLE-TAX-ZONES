import { DEFAULT_ZONE_HANDLES } from "./tax-zones.js";

export const FUNCTION_HANDLE = "tax-zone-discount";
export const VALIDATION_FUNCTION_HANDLE = "tax-zone-validation";
export const FUNCTION_CONFIGURATION_KEY = "function-configuration";
export const DISCOUNT_ID_KEY = "tax_zone_discount_id";
export const VALIDATION_ID_KEY = "tax_zone_validation_id";
export const DISCOUNT_TITLE = "Precio sin IVA";
export const VALIDATION_TITLE = "Direcciones de zona fiscal";
export const REQUIRED_DISCOUNT_SCOPES = ["write_discounts"];
export const REQUIRED_VALIDATION_SCOPES = ["write_validations"];
export const REQUIRED_METAOBJECT_SCOPES = ["read_metaobjects", "write_metaobjects"];

export { DEFAULT_ZONE_HANDLES };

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

export function readEnabled(value, fallback = true) {
  if (value === false || value === "false" || value === 0 || value === "0") {
    return false;
  }
  if (value === true || value === "true" || value === 1 || value === "1") {
    return true;
  }
  return fallback;
}

export function slugHandle(name) {
  const slug = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug ? `custom-${slug}` : "custom-zona";
}

function uniqueHandle(base, used) {
  if (!used.has(base)) return base;
  let index = 2;
  while (used.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export function zoneNeedsProvince(zone) {
  return !DEFAULT_ZONE_HANDLES.includes(zone?.handle) && !(zone?.provinceCodes || []).length;
}

function normalizeZone(zone, fallbackEnabled = true) {
  const handle = String(zone.handle || slugHandle(zone.name));
  const provinceCodes = Array.isArray(zone.provinceCodes)
    ? zone.provinceCodes.map((code) => String(code).toUpperCase())
    : parseList(zone.provinceCodes).map((code) => code.toUpperCase());
  const postalOnly = !DEFAULT_ZONE_HANDLES.includes(handle) && provinceCodes.length === 0;
  return {
    handle,
    name: String(zone.name || zone.handle || "Zona"),
    countryCode: String(zone.countryCode || "ES").toUpperCase(),
    postalPrefixes: Array.isArray(zone.postalPrefixes) ? zone.postalPrefixes : parseList(zone.postalPrefixes),
    postalCodes: Array.isArray(zone.postalCodes) ? zone.postalCodes : parseList(zone.postalCodes),
    provinceCodes,
    enabled: postalOnly ? false : readEnabled(zone.enabled, fallbackEnabled),
    needsProvince: postalOnly,
  };
}

function zoneFromForm(formData, zone) {
  return normalizeZone({
    handle: zone.handle,
    name: formData.get(`name-${zone.handle}`) || zone.name,
    countryCode: formData.get(`country-${zone.handle}`) || zone.countryCode,
    postalPrefixes: zone.postalPrefixes || [],
    postalCodes: zone.postalCodes || [],
    provinceCodes: parseList(formData.get(`provinces-${zone.handle}`) ?? (zone.provinceCodes || []).join(", ")),
    enabled: formData.get(`zone-${zone.handle}`) === "on",
  }, false);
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

  const usedHandles = new Set(settings.zones.map((zone) => zone.handle));
  const extraZones = String(formData.get("savedCustomZones") || "");
  if (extraZones) {
    try {
      const parsed = JSON.parse(extraZones);
      if (Array.isArray(parsed)) {
        for (const zone of parsed) {
          if (!zone?.handle || usedHandles.has(zone.handle)) continue;
          if (formData.get(`delete-${zone.handle}`) === "on") continue;
          const edited = zoneFromForm(formData, zone);
          if (!edited.name) continue;
          settings.zones.push(edited);
          usedHandles.add(edited.handle);
        }
      }
    } catch {
      throw new Error("No se pudieron leer las zonas propias guardadas.");
    }
  }

  const customName = String(formData.get("customName") || "").trim();
  const customCountry = String(formData.get("customCountry") || "ES")
    .trim()
    .toUpperCase();
  const customProvinces = parseList(formData.get("customProvinces")).map((code) =>
    code.toUpperCase(),
  );

  if (customName && customProvinces.length) {
    const handle = uniqueHandle(slugHandle(customName), usedHandles);
    settings.zones.push({
      handle,
      name: customName,
      countryCode: customCountry || "ES",
      postalPrefixes: [],
      postalCodes: [],
      provinceCodes: customProvinces,
      enabled: true,
      needsProvince: false,
    });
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
      enabled: zone.enabled === true && ((zone.provinceCodes || defaultProvinceCodes(zone.handle)).length > 0),
    })),
  };
}

export function comparableSettings(settings) {
  const source = settings && typeof settings === "object" ? settings : defaultSettings();
  return {
    enabled: source.enabled !== false,
    pricesIncludeVat: source.pricesIncludeVat !== false,
    defaultVatRate: Number(source.defaultVatRate) || 21,
    adjustShipping: source.adjustShipping !== false,
    allowDifferentAddresses: source.allowDifferentAddresses === true,
    zones: (source.zones || []).map((zone) => ({
      handle: zone.handle,
      name: zone.name,
      countryCode: zone.countryCode,
      postalPrefixes: [...(zone.postalPrefixes || [])],
      postalCodes: [...(zone.postalCodes || [])],
      provinceCodes: [...(zone.provinceCodes || defaultProvinceCodes(zone.handle))],
      enabled: readEnabled(zone.enabled, true),
    })),
  };
}

export function settingsMatch(expected, actual) {
  return JSON.stringify(comparableSettings(expected)) === JSON.stringify(comparableSettings(actual));
}

export function configurationMatch(expected, actual) {
  const left = toFunctionConfiguration(comparableSettings(expected));
  const right = actual && typeof actual === "object" ? actual : {};
  const rightZones = Array.isArray(right.zones) ? right.zones : [];
  if (Boolean(left.enabled) !== Boolean(right.enabled !== false && right.enabled !== "false")) {
    return false;
  }
  if (left.zones.length !== rightZones.length) return false;
  return left.zones.every((zone, index) => {
    const other = rightZones[index] || {};
    return (
      zone.name === other.name &&
      readEnabled(zone.enabled, true) === readEnabled(other.enabled, true)
    );
  });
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

export function throwUserErrors(userErrors, action) {
  if (userErrors?.length) {
    throw new Error(`${action}: ${userErrors.map((error) => error.message).join("; ")}`);
  }
}

export function isMissingCheckoutResource(errors) {
  const list = Array.isArray(errors) ? errors : [];
  if (!list.length) return false;
  return list.every((error) => {
    const code = String(error?.code || "").toUpperCase();
    const message = String(error?.message || "");
    return (
      code === "NOT_FOUND" ||
      code === "FUNCTION_NOT_FOUND" ||
      /extension not found|function not found|validation not found|discount not found|does not exist|not found/i.test(
        message,
      )
    );
  });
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

function zoneFromMetaobject(node) {
  return normalizeZone({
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
    enabled: node.enabled?.jsonValue ?? node.enabled?.value,
  });
}

async function loadMetaobjects(admin) {
  const withProvinces = await graphql(
    admin,
    `#graphql
      query TaxZoneMetaobjects {
        metaobjects(type: "$app:tax_zone", first: 50) {
          nodes {
            id
            handle
            name: field(key: "name") { value }
            countryCode: field(key: "country_code") { value }
            postalPrefixes: field(key: "postal_prefixes") { jsonValue }
            postalCodes: field(key: "postal_codes") { jsonValue }
            provinceCodes: field(key: "province_codes") { jsonValue }
            enabled: field(key: "enabled") { jsonValue value }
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
            id
            handle
            name: field(key: "name") { value }
            countryCode: field(key: "country_code") { value }
            postalPrefixes: field(key: "postal_prefixes") { jsonValue }
            postalCodes: field(key: "postal_codes") { jsonValue }
            enabled: field(key: "enabled") { jsonValue value }
          }
        }
      }
    `,
    undefined,
    { optional: true },
  );

  if (fallback.errors.length) {
    return [];
  }

  return fallback.data?.metaobjects?.nodes || [];
}

function mergeStoredZones(storedZones, metaobjects) {
  if (Array.isArray(storedZones) && storedZones.length) {
    return storedZones.map((zone) => normalizeZone(zone));
  }
  if (metaobjects.length) {
    return metaobjects.map((node) => zoneFromMetaobject(node));
  }
  return defaultSettings().zones;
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
  const grantedScopes = grantedScopeHandles(data.currentAppInstallation);
  const metaobjects = hasScopes(grantedScopes, ["read_metaobjects"])
    ? await loadMetaobjects(admin)
    : [];
  settings.zones = mergeStoredZones(stored?.zones, metaobjects).map((zone) => normalizeZone(zone));
  settings.enabled = readEnabled(settings.enabled, true);
  settings.pricesIncludeVat = readEnabled(settings.pricesIncludeVat, true);
  settings.adjustShipping = readEnabled(settings.adjustShipping, true);
  settings.allowDifferentAddresses = settings.allowDifferentAddresses === true;

  return {
    shopId: data.shop.id,
    discountId: metafieldValue(data.shop.discountIdApp, data.shop.discountIdLegacy),
    validationId: metafieldValue(data.shop.validationIdApp, data.shop.validationIdLegacy),
    grantedScopes,
    settings,
    metaobjects,
  };
}

function missingRequiredScopes(granted) {
  return (
    !hasScopes(granted, REQUIRED_DISCOUNT_SCOPES) ||
    !hasScopes(granted, REQUIRED_VALIDATION_SCOPES) ||
    !hasScopes(granted, REQUIRED_METAOBJECT_SCOPES)
  );
}

async function findExistingDiscountId(admin, storedDiscountId) {
  if (storedDiscountId) {
    const existing = await graphql(
      admin,
      `#graphql
        query DiscountNodeId($id: ID!) {
          discountNode(id: $id) {
            id
            discount {
              ... on DiscountAutomaticApp {
                title
                status
                discountId
              }
            }
          }
        }
      `,
      { id: storedDiscountId },
      { optional: true },
    );
    if (existing.data?.discountNode?.id) {
      return existing.data.discountNode.id;
    }
  }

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
    (node) => node.discount?.title === DISCOUNT_TITLE && (node.discount?.discountId || node.id),
  );
  return match?.id || match?.discount?.discountId || null;
}

async function readValidationById(admin, validationId) {
  if (!validationId) return null;

  const result = await graphql(
    admin,
    `#graphql
      query ValidationNodeId($id: ID!) {
        validation(id: $id) {
          id
          title
          enabled
        }
      }
    `,
    { id: validationId },
    { optional: true },
  );

  if (result.errors.length) {
    if (isMissingCheckoutResource(result.errors)) return null;
    throw new Error(result.errors.map((error) => error.message).join("; "));
  }

  return result.data?.validation?.id || null;
}

async function findExistingValidationId(admin, storedValidationId) {
  const liveId = await readValidationById(admin, storedValidationId);
  if (liveId) return liveId;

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

async function upsertZone(admin, zone, enabledValue) {
  const data = await graphql(
    admin,
    `#graphql
      mutation UpsertTaxZone($handle: MetaobjectHandleInput!, $values: JSON!) {
        metaobjectUpsert(handle: $handle, values: $values) {
          metaobject {
            id
            handle
            enabled: field(key: "enabled") { jsonValue value }
          }
          userErrors { field message code }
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
        enabled: enabledValue,
      },
    },
  );

  return data.metaobjectUpsert;
}

async function saveZones(admin, zones) {
  const existing = await loadMetaobjects(admin);
  const keptHandles = new Set(zones.map((zone) => zone.handle));

  for (const zone of zones) {
    let result = await upsertZone(admin, zone, zone.enabled === true);
    if (result?.userErrors?.length) {
      result = await upsertZone(admin, zone, zone.enabled === true ? "true" : "false");
    }
    throwUserErrors(result?.userErrors, `No se pudo guardar la zona ${zone.name}`);

    const savedEnabled = readEnabled(
      result?.metaobject?.enabled?.jsonValue ?? result?.metaobject?.enabled?.value,
      true,
    );
    if (savedEnabled !== (zone.enabled === true)) {
      throw new Error(`La zona ${zone.name} no quedó guardada como ${zone.enabled ? "activa" : "inactiva"}.`);
    }
  }

  for (const node of existing) {
    if (DEFAULT_ZONE_HANDLES.includes(node.handle) || keptHandles.has(node.handle)) {
      continue;
    }
    const deleted = await graphql(
      admin,
      `#graphql
        mutation DeleteTaxZone($id: ID!) {
          metaobjectDelete(id: $id) {
            deletedId
            userErrors { field message code }
          }
        }
      `,
      { id: node.id },
    );
    throwUserErrors(deleted.metaobjectDelete?.userErrors, `No se pudo borrar la zona ${node.handle}`);
  }
}

async function setOwnerConfiguration(admin, ownerId, configuration, label) {
  const data = await graphql(
    admin,
    `#graphql
      mutation SetFunctionConfiguration($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          metafields { id key namespace }
          userErrors { field message }
        }
      }
    `,
    {
      metafields: [
        {
          ownerId,
          namespace: "$app",
          key: FUNCTION_CONFIGURATION_KEY,
          type: "json",
          value: JSON.stringify(configuration),
        },
      ],
    },
  );
  throwUserErrors(data.metafieldsSet?.userErrors, label);
}

async function readFunctionConfigurations(admin, discountId, validationId) {
  if (!discountId && !validationId) {
    return { discount: null, validation: null };
  }

  const data = await graphql(
    admin,
    `#graphql
      query ReadFunctionConfiguration($discountId: ID!, $validationId: ID!, $includeDiscount: Boolean!, $includeValidation: Boolean!) {
        discountNode(id: $discountId) @include(if: $includeDiscount) {
          id
          metafield(namespace: "$app", key: "function-configuration") {
            jsonValue
          }
        }
        validation(id: $validationId) @include(if: $includeValidation) {
          id
          enabled
          metafield(namespace: "$app", key: "function-configuration") {
            jsonValue
          }
        }
      }
    `,
    {
      discountId: discountId || "gid://shopify/DiscountAutomaticNode/0",
      validationId: validationId || "gid://shopify/Validation/0",
      includeDiscount: Boolean(discountId),
      includeValidation: Boolean(validationId),
    },
  );

  return {
    discount: data.discountNode?.metafield?.jsonValue || null,
    validation: data.validation?.metafield?.jsonValue || null,
    validationEnabled: data.validation?.enabled,
  };
}

async function ensureDiscount(admin, existingDiscountId, configuration, { activate = true } = {}) {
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
        },
      },
    );
    throwUserErrors(updated.discountAutomaticAppUpdate?.userErrors, "No se pudo actualizar el descuento");
    await setOwnerConfiguration(admin, discountId, configuration, "No se pudo guardar la configuración del descuento");
    if (activate) {
      await setDiscountActive(admin, discountId, true);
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

  throwUserErrors(created.discountAutomaticAppCreate?.userErrors, "No se pudo crear el descuento");
  const createdId = created.discountAutomaticAppCreate.automaticAppDiscount.discountId;
  await setOwnerConfiguration(admin, createdId, configuration, "No se pudo guardar la configuración del descuento");
  return createdId;
}

async function ensureValidation(admin, existingValidationId, configuration, { activate = true } = {}) {
  const metafields = [
    {
      namespace: "$app",
      key: FUNCTION_CONFIGURATION_KEY,
      type: "json",
      value: JSON.stringify(configuration),
    },
  ];
  let validationId = await findExistingValidationId(admin, existingValidationId);

  if (validationId) {
    const updated = await graphql(
      admin,
      `#graphql
        mutation UpdateTaxZoneValidation($id: ID!, $validation: ValidationUpdateInput!) {
          validationUpdate(id: $id, validation: $validation) {
            validation { id }
            userErrors { field message code }
          }
        }
      `,
      {
        id: validationId,
        validation: {
          title: VALIDATION_TITLE,
          enable: activate,
          blockOnFailure: false,
        },
      },
      { optional: true },
    );
    const updateErrors = [
      ...(updated.errors || []),
      ...(updated.data?.validationUpdate?.userErrors || []),
    ];
    if (updateErrors.length && isMissingCheckoutResource(updateErrors)) {
      validationId = null;
    } else if (updated.errors.length) {
      throw new Error(updated.errors.map((error) => error.message).join("; "));
    } else {
      throwUserErrors(updated.data?.validationUpdate?.userErrors, "No se pudo actualizar la validación");
      if (!updated.data?.validationUpdate?.validation?.id) {
        validationId = null;
      } else {
        await setOwnerConfiguration(admin, validationId, configuration, "No se pudo guardar la configuración de la validación");
        return validationId;
      }
    }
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
        enable: activate,
        blockOnFailure: false,
        metafields,
      },
    },
  );

  throwUserErrors(created.validationCreate?.userErrors, "No se pudo crear la validación");
  const createdId = created.validationCreate.validation.id;
  await setOwnerConfiguration(admin, createdId, configuration, "No se pudo guardar la configuración de la validación");
  return createdId;
}

async function setDiscountActive(admin, discountId, active) {
  if (!discountId) return;
  if (active) {
    const data = await graphql(
      admin,
      `#graphql
        mutation ActivateDiscount($id: ID!) {
          discountAutomaticActivate(id: $id) {
            automaticDiscountNode { id }
            userErrors { field message }
          }
        }
      `,
      { id: discountId },
    );
    const errors = data.discountAutomaticActivate?.userErrors || [];
    const ignorable = errors.every((error) => /already active|already enabled/i.test(error.message || ""));
    if (errors.length && !ignorable) {
      throwUserErrors(errors, "No se pudo activar el descuento");
    }
    return;
  }

  const data = await graphql(
    admin,
    `#graphql
      mutation DeactivateDiscount($id: ID!) {
        discountAutomaticDeactivate(id: $id) {
          automaticDiscountNode { id }
          userErrors { field message }
        }
      }
    `,
    { id: discountId },
  );
  const errors = data.discountAutomaticDeactivate?.userErrors || [];
  const ignorable = errors.every((error) => /already expired|already inactive|not active/i.test(error.message || ""));
  if (errors.length && !ignorable) {
    throwUserErrors(errors, "No se pudo desactivar el descuento");
  }
}

async function setValidationActive(admin, validationId, active) {
  if (!validationId) return;
  const result = await graphql(
    admin,
    `#graphql
      mutation SetValidationEnabled($id: ID!, $validation: ValidationUpdateInput!) {
        validationUpdate(id: $id, validation: $validation) {
          validation { id enabled blockOnFailure }
          userErrors { field message code }
        }
      }
    `,
    {
      id: validationId,
      validation: {
        enable: active,
        blockOnFailure: false,
      },
    },
    { optional: true },
  );
  const errors = [
    ...(result.errors || []),
    ...(result.data?.validationUpdate?.userErrors || []),
  ];
  if (errors.length && isMissingCheckoutResource(errors)) {
    console.warn("[tax-zones] validation already missing", { validationId, active });
    return;
  }
  if (result.errors.length) {
    throw new Error(result.errors.map((error) => error.message).join("; "));
  }
  throwUserErrors(
    result.data?.validationUpdate?.userErrors,
    active ? "No se pudo activar la validación" : "No se pudo desactivar la validación",
  );
}

async function writeShopSettings(admin, current, settings, discountId, validationId) {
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

  const saved = await graphql(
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
  throwUserErrors(saved.metafieldsSet?.userErrors, "No se pudieron guardar los ajustes");

  const staleIds = [];
  if (!discountId && current.discountId) {
    staleIds.push({ ownerId: current.shopId, namespace: "$app", key: DISCOUNT_ID_KEY });
  }
  if (!validationId && current.validationId) {
    staleIds.push({ ownerId: current.shopId, namespace: "$app", key: VALIDATION_ID_KEY });
  }
  if (staleIds.length) {
    const deleted = await graphql(
      admin,
      `#graphql
        mutation ClearCheckoutIds($metafields: [MetafieldIdentifierInput!]!) {
          metafieldsDelete(metafields: $metafields) {
            userErrors { field message }
          }
        }
      `,
      { metafields: staleIds },
      { optional: true },
    );
    if (deleted.errors.length && !isMissingCheckoutResource(deleted.errors)) {
      throw new Error(deleted.errors.map((error) => error.message).join("; "));
    }
    throwUserErrors(deleted.data?.metafieldsDelete?.userErrors, "No se pudieron limpiar los identificadores antiguos");
  }
}

export async function verifySavedSettings(admin, expected, { discountId, validationId, requireFunctions = true, requireMetaobjects = true } = {}) {
  const reloaded = await loadSettings(admin);
  if (!settingsMatch(expected, reloaded.settings)) {
    throw new Error("Los ajustes releídos no coinciden con lo guardado.");
  }

  if (requireMetaobjects) {
    const metaobjects = reloaded.metaobjects || [];
    for (const zone of expected.zones) {
      const stored = metaobjects.find((node) => node.handle === zone.handle);
      if (!stored) {
        throw new Error(`La zona ${zone.name} no aparece al releer Shopify.`);
      }
      const storedEnabled = readEnabled(stored.enabled?.jsonValue ?? stored.enabled?.value, true);
      if (storedEnabled !== (zone.enabled === true)) {
        throw new Error(`La zona ${zone.name} no quedó ${zone.enabled ? "activa" : "inactiva"} en Shopify.`);
      }
    }

    for (const node of metaobjects) {
      if (!expected.zones.some((zone) => zone.handle === node.handle)) {
        throw new Error(`La zona ${node.handle} sigue existiendo después de borrarla.`);
      }
    }
  }

  if (requireFunctions && (discountId || validationId)) {
    const configs = await readFunctionConfigurations(admin, discountId, validationId);
    if (discountId && !configurationMatch(expected, configs.discount)) {
      throw new Error("La Function de descuento no recibió la configuración guardada.");
    }
    if (validationId && !configurationMatch(expected, configs.validation)) {
      throw new Error("La Function de validación no recibió la configuración guardada.");
    }
  }

  return reloaded;
}

export async function saveSettings(admin, settings, { activate = true } = {}) {
  const current = await loadSettings(admin);
  const configuration = toFunctionConfiguration(settings);
  const canManageDiscounts = hasScopes(current.grantedScopes, REQUIRED_DISCOUNT_SCOPES);
  const canManageValidations = hasScopes(current.grantedScopes, REQUIRED_VALIDATION_SCOPES);
  const canManageMetaobjects = hasScopes(current.grantedScopes, REQUIRED_METAOBJECT_SCOPES);

  if (canManageMetaobjects) {
    await saveZones(admin, settings.zones);
  }

  let discountId = current.discountId;
  if (canManageDiscounts && activate) {
    discountId = await ensureDiscount(admin, current.discountId, configuration, { activate: true });
  } else if (canManageDiscounts && current.discountId) {
    discountId = await findExistingDiscountId(admin, current.discountId);
    await setOwnerConfiguration(admin, discountId, configuration, "No se pudo guardar la configuración del descuento");
  }

  let validationId = current.validationId;
  if (canManageValidations && activate) {
    validationId = await ensureValidation(admin, current.validationId, configuration, { activate: true });
  } else if (canManageValidations) {
    validationId = await findExistingValidationId(admin, current.validationId);
    if (validationId) {
      await setOwnerConfiguration(admin, validationId, configuration, "No se pudo guardar la configuración de la validación");
    }
  }

  await writeShopSettings(admin, current, settings, discountId, validationId);
  const verified = await verifySavedSettings(admin, settings, {
    discountId: canManageDiscounts ? discountId : null,
    validationId: canManageValidations ? validationId : null,
    requireFunctions: canManageDiscounts || canManageValidations,
    requireMetaobjects: canManageMetaobjects,
  });

  return {
    discountId,
    validationId,
    settings: verified.settings,
    grantedScopes: current.grantedScopes,
    missingScopes: missingRequiredScopes(current.grantedScopes),
  };
}

export async function deactivateTaxZoneFeatures(admin) {
  const current = await loadSettings(admin);
  const canManageDiscounts = hasScopes(current.grantedScopes, REQUIRED_DISCOUNT_SCOPES);
  const canManageValidations = hasScopes(current.grantedScopes, REQUIRED_VALIDATION_SCOPES);
  const discountId = canManageDiscounts
    ? await findExistingDiscountId(admin, current.discountId)
    : current.discountId;
  const validationId = canManageValidations
    ? await findExistingValidationId(admin, current.validationId)
    : current.validationId;

  if (canManageDiscounts && discountId) {
    await setDiscountActive(admin, discountId, false);
  }
  if (canManageValidations && validationId) {
    await setValidationActive(admin, validationId, false);
  } else if (canManageValidations && current.validationId && current.validationId !== validationId) {
    console.warn("[tax-zones] stale validation id ignored", {
      storedValidationId: current.validationId,
    });
  }

  if (discountId !== current.discountId || validationId !== current.validationId) {
    await writeShopSettings(admin, current, current.settings, discountId, validationId);
  }

  return {
    ...current,
    discountId,
    validationId,
    missingScopes: missingRequiredScopes(current.grantedScopes),
  };
}

export async function clearStoredCheckoutIds(admin) {
  const current = await loadSettings(admin);
  await writeShopSettings(admin, current, current.settings, null, null);
}

export async function ensureTaxZonesReady(admin) {
  const current = await loadSettings(admin);
  return withShopLock(current.shopId, async () => {
    const latest = await loadSettings(admin);
    const canManageDiscounts = hasScopes(latest.grantedScopes, REQUIRED_DISCOUNT_SCOPES);
    const canManageValidations = hasScopes(latest.grantedScopes, REQUIRED_VALIDATION_SCOPES);
    const configuration = toFunctionConfiguration(latest.settings);

    if (!canManageDiscounts || !canManageValidations) {
      return {
        ...latest,
        discountId: canManageDiscounts
          ? await findExistingDiscountId(admin, latest.discountId)
          : latest.discountId,
        validationId: canManageValidations
          ? await findExistingValidationId(admin, latest.validationId)
          : latest.validationId,
        missingScopes: true,
      };
    }

    const discountId = await ensureDiscount(admin, latest.discountId, configuration, { activate: true });
    const validationId = await ensureValidation(admin, latest.validationId, configuration, { activate: true });

    if (discountId !== latest.discountId || validationId !== latest.validationId) {
      await writeShopSettings(admin, latest, latest.settings, discountId, validationId);
    }

    return {
      ...latest,
      discountId,
      validationId,
      missingScopes: missingRequiredScopes(latest.grantedScopes),
    };
  });
}
