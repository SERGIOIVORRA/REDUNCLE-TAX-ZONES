const DEFAULT_VAT_RATE = 21;

export function normalizePostalCode(zip) {
  return String(zip || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function normalizeProvinceCode(provinceCode) {
  return String(provinceCode || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function parseConfiguration(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const zones = Array.isArray(source.zones) ? source.zones : [];

  return {
    enabled: source.enabled !== false,
    pricesIncludeVat: source.pricesIncludeVat !== false,
    defaultVatRate: Number(source.defaultVatRate) > 0 ? Number(source.defaultVatRate) : DEFAULT_VAT_RATE,
    adjustShipping: source.adjustShipping !== false,
    allowDifferentAddresses: source.allowDifferentAddresses === true,
    zones: zones
      .filter((zone) => zone && zone.enabled !== false)
      .map((zone) => ({
        name: String(zone.name || "Zona"),
        countryCode: String(zone.countryCode || "ES").toUpperCase(),
        postalPrefixes: Array.isArray(zone.postalPrefixes)
          ? zone.postalPrefixes.map((prefix) => normalizePostalCode(prefix)).filter(Boolean)
          : [],
        postalCodes: Array.isArray(zone.postalCodes)
          ? zone.postalCodes.map((code) => normalizePostalCode(code)).filter(Boolean)
          : [],
        provinceCodes: Array.isArray(zone.provinceCodes)
          ? zone.provinceCodes.map((code) => normalizeProvinceCode(code)).filter(Boolean)
          : [],
      })),
  };
}

export function isAddressComplete(address) {
  if (!address) return false;
  const countryCode = String(address.countryCode || "").toUpperCase();
  if (!countryCode) return false;
  return Boolean(normalizePostalCode(address.zip) || normalizeProvinceCode(address.provinceCode));
}

export function findMatchingZone(configuration, address) {
  if (!configuration?.enabled || !address) return null;

  const countryCode = String(address.countryCode || "").toUpperCase();
  if (!countryCode) return null;

  const postalCode = normalizePostalCode(address.zip);
  const provinceCode = normalizeProvinceCode(address.provinceCode);

  return (
    configuration.zones.find((zone) => {
      if (zone.countryCode !== countryCode) return false;
      if (postalCode) {
        if (zone.postalCodes.includes(postalCode)) return true;
        return zone.postalPrefixes.some((prefix) => postalCode.startsWith(prefix));
      }
      return Boolean(provinceCode) && zone.provinceCodes.includes(provinceCode);
    }) || null
  );
}

export function readShippingAddress(cart) {
  const groups = Array.isArray(cart?.deliveryGroups) ? cart.deliveryGroups : [];
  for (const group of groups) {
    if (isAddressComplete(group?.deliveryAddress)) {
      return group.deliveryAddress;
    }
  }
  return null;
}

export function readBillingAddress(cart) {
  return isAddressComplete(cart?.billingAddress) ? cart.billingAddress : null;
}

export function validateTaxZoneAddresses({
  configuration,
  buyerJourneyStep,
  cart,
}) {
  if (buyerJourneyStep === "CART_INTERACTION") {
    return [];
  }

  const billingAddress = readBillingAddress(cart);
  const shippingAddress = readShippingAddress(cart);
  if (!billingAddress || !shippingAddress) {
    return [];
  }

  const billingZone = findMatchingZone(configuration, billingAddress);
  const shippingZone = findMatchingZone(configuration, shippingAddress);

  if (billingZone && !shippingZone) {
    return [
      {
        message:
          "La facturación está en una zona sin IVA y el envío no. Usa la misma dirección en facturación y envío.",
        target: "$.cart",
      },
    ];
  }

  if (shippingZone && !billingZone) {
    if (configuration.allowDifferentAddresses) {
      return [];
    }
    return [
      {
        message:
          "El envío va a una zona sin IVA y la facturación no. Usa la misma dirección en envío y facturación.",
        target: "$.cart",
      },
    ];
  }

  if (billingZone && shippingZone && billingZone.name !== shippingZone.name) {
    return [
      {
        message:
          "La facturación y el envío están en zonas fiscales distintas. Usa la misma dirección en las dos.",
        target: "$.cart",
      },
    ];
  }

  return [];
}
