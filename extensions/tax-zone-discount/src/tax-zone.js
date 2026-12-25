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

export function parseConfiguration(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const zones = Array.isArray(source.zones) ? source.zones : [];

  return {
    enabled: source.enabled !== false,
    pricesIncludeVat: source.pricesIncludeVat !== false,
    defaultVatRate: Number(source.defaultVatRate) > 0 ? Number(source.defaultVatRate) : DEFAULT_VAT_RATE,
    adjustShipping: source.adjustShipping !== false,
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
      })),
  };
}

export function findMatchingZone(configuration, address) {
  if (!configuration?.enabled || !address) return null;

  const countryCode = String(address.countryCode || "").toUpperCase();
  const postalCode = normalizePostalCode(address.zip);
  if (!countryCode || !postalCode) return null;

  return (
    configuration.zones.find((zone) => {
      if (zone.countryCode !== countryCode) return false;
      if (zone.postalCodes.includes(postalCode)) return true;
      return zone.postalPrefixes.some((prefix) => postalCode.startsWith(prefix));
    }) || null
  );
}

export function readDeliveryAddress(cart) {
  const groups = Array.isArray(cart?.deliveryGroups) ? cart.deliveryGroups : [];
  for (const group of groups) {
    if (group?.deliveryAddress?.zip && group?.deliveryAddress?.countryCode) {
      return group.deliveryAddress;
    }
  }
  return groups[0]?.deliveryAddress || null;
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
