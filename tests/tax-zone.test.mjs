import assert from "node:assert/strict";
import test from "node:test";
import {
  findMatchingZone,
  parseConfiguration,
  vatIncludedAmount,
} from "../extensions/tax-zone-discount/src/tax-zone.js";
import {
  defaultSettings,
  settingsFromForm,
  toFunctionConfiguration,
} from "../app/tax-zones.server.js";

const configuration = parseConfiguration(toFunctionConfiguration(defaultSettings()));

test("121 euros with 21% VAT become 21 euros of discount", () => {
  assert.equal(vatIncludedAmount(121, 21), 21);
  assert.equal(vatIncludedAmount(110, 10), 10);
  assert.equal(vatIncludedAmount(12.1, 21), 2.1);
});

test("Canarias, Ceuta and Melilla match Spanish postcodes", () => {
  assert.equal(findMatchingZone(configuration, { countryCode: "ES", zip: "35001" })?.name, "Canarias");
  assert.equal(findMatchingZone(configuration, { countryCode: "ES", zip: "38001" })?.name, "Canarias");
  assert.equal(findMatchingZone(configuration, { countryCode: "ES", zip: "51001" })?.name, "Ceuta");
  assert.equal(findMatchingZone(configuration, { countryCode: "ES", zip: "52001" })?.name, "Melilla");
  assert.equal(findMatchingZone(configuration, { countryCode: "ES", zip: "28013" }), null);
});

test("disabled zones do not match", () => {
  const settings = defaultSettings();
  settings.zones = settings.zones.map((zone) =>
    zone.handle === "canarias" ? { ...zone, enabled: false } : zone,
  );
  const parsed = parseConfiguration(toFunctionConfiguration(settings));
  assert.equal(findMatchingZone(parsed, { countryCode: "ES", zip: "35001" }), null);
});

test("custom zone from the form is stored", () => {
  const formData = new FormData();
  formData.set("enabled", "on");
  formData.set("pricesIncludeVat", "on");
  formData.set("adjustShipping", "on");
  formData.set("defaultVatRate", "21");
  formData.set("zone-canarias", "on");
  formData.set("zone-ceuta", "on");
  formData.set("zone-melilla", "on");
  formData.set("customName", "Andorra");
  formData.set("customCountry", "AD");
  formData.set("customPrefixes", "AD");

  const settings = settingsFromForm(formData);
  assert.equal(settings.zones.at(-1).name, "Andorra");
  assert.equal(settings.zones.at(-1).countryCode, "AD");
});
