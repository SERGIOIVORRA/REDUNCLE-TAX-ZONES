const DEFAULT_VAT_RATE = 21;

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function vatIncludedAmount(gross, rate) {
  const amount = Number(gross);
  const vatRate = Number(rate);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (!Number.isFinite(vatRate) || vatRate <= 0) return 0;
  return roundMoney(amount - amount / (1 + vatRate / 100));
}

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

export function zoneKey(zone) {
  return zone?.name || null;
}

export function addressesConflict(configuration, shippingAddress, billingAddress) {
  if (!isAddressComplete(shippingAddress) || !isAddressComplete(billingAddress)) {
    return false;
  }
  return zoneKey(findMatchingZone(configuration, shippingAddress)) !==
    zoneKey(findMatchingZone(configuration, billingAddress));
}

export function readDiscountAddress(configuration, cart) {
  const shippingAddress = readShippingAddress(cart);
  const billingAddress = readBillingAddress(cart);

  if (shippingAddress && billingAddress && addressesConflict(configuration, shippingAddress, billingAddress)) {
    return null;
  }

  return shippingAddress || billingAddress || null;
}

export function readLineVatRate(line, fallbackRate) {
  const raw = line?.merchandise?.product?.vatRate?.jsonValue;
  const rate = Number(raw);
  return Number.isFinite(rate) && rate > 0 ? rate : fallbackRate;
}

export function isLineExcluded(line) {
  return line?.merchandise?.product?.excludeTaxZone?.jsonValue === true;
}

export function discountMessage(zoneName) {
  return `Precio sin IVA - ${zoneName}`;
}

export function calculateProductDiscounts(configuration, cart) {
  if (!configuration?.enabled || !configuration.pricesIncludeVat) return [];

  const zone = findMatchingZone(configuration, readDiscountAddress(configuration, cart));
  if (!zone) return [];

  const discounts = [];
  for (const line of cart?.lines || []) {
    if (isLineExcluded(line)) continue;

    const quantity = Number(line.quantity) > 0 ? Number(line.quantity) : 1;
    const lineAmount = Number(line?.cost?.subtotalAmount?.amount);
    const discountAmount = vatIncludedAmount(
      Number.isFinite(lineAmount) ? lineAmount : 0,
      readLineVatRate(line, configuration.defaultVatRate),
    );
    if (discountAmount <= 0) continue;

    discounts.push({
      id: line.id,
      quantity,
      amount: discountAmount,
      message: discountMessage(zone.name),
      zone: zone.name,
    });
  }

  return discounts;
}

export function calculateShippingDiscounts(configuration, cart) {
  if (!configuration?.enabled || !configuration.pricesIncludeVat || !configuration.adjustShipping) {
    return [];
  }

  const shippingAddress = readShippingAddress(cart);
  const billingAddress = readBillingAddress(cart);
  if (shippingAddress && billingAddress && addressesConflict(configuration, shippingAddress, billingAddress)) {
    return [];
  }

  const discounts = [];
  for (const group of cart?.deliveryGroups || []) {
    const zone = findMatchingZone(configuration, group.deliveryAddress);
    if (!zone) continue;

    for (const option of group.deliveryOptions || []) {
      if (option.deliveryMethodType && option.deliveryMethodType !== "SHIPPING") continue;
      const discountAmount = vatIncludedAmount(option?.cost?.amount, configuration.defaultVatRate);
      if (discountAmount <= 0) continue;
      discounts.push({
        handle: option.handle,
        amount: discountAmount,
        message: discountMessage(zone.name),
        zone: zone.name,
      });
    }
  }

  return discounts;
}
