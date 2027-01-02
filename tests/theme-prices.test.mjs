import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  defaultThemePriceSettings,
  findThemeZone,
  formatMoneyLike,
  netFromGross,
  parseMoney,
  provinceFromGeo,
  themePriceSettingsFromForm,
  visitorIpFromHeaders,
  zoneDiscrepancies,
} from "../app/theme-prices-core.js";
import { DEFAULT_ZONES } from "../app/tax-zones.server.js";

const zones = DEFAULT_ZONES.map((zone) => ({ ...zone, enabled: true }));

test("theme prices stay disabled by default", () => {
  assert.equal(defaultThemePriceSettings().enabled, false);
  assert.deepEqual(defaultThemePriceSettings().zoneHandles, []);
});

test("121 euros with 21% VAT display as 100 euros", () => {
  assert.equal(netFromGross(121, 21), 100);
  assert.equal(netFromGross(110, 10), 100);
});

test("Canarias, Ceuta and Melilla are detected from IP region data", () => {
  assert.equal(provinceFromGeo({ countryCode: "ES", region: "CN" }).provinceCode, "GC");
  assert.equal(provinceFromGeo({ countryCode: "ES", region: "GC" }).provinceCode, "GC");
  assert.equal(provinceFromGeo({ countryCode: "ES", region: "TF" }).provinceCode, "TF");
  assert.equal(provinceFromGeo({ countryCode: "ES", city: "Ceuta" }).provinceCode, "CE");
  assert.equal(provinceFromGeo({ countryCode: "ES", city: "Melilla" }).provinceCode, "ML");
  assert.equal(provinceFromGeo({ countryCode: "ES", region: "M", city: "Madrid" }).provinceCode, "M");
});

test("selected theme territories match Canarias and ignore Madrid", () => {
  const settings = { enabled: true, zoneHandles: ["canarias", "ceuta", "melilla"] };
  assert.equal(findThemeZone(zones, { countryCode: "ES", provinceCode: "GC" }, settings)?.handle, "canarias");
  assert.equal(findThemeZone(zones, { countryCode: "ES", provinceCode: "TF" }, settings)?.handle, "canarias");
  assert.equal(findThemeZone(zones, { countryCode: "ES", provinceCode: "CE" }, settings)?.handle, "ceuta");
  assert.equal(findThemeZone(zones, { countryCode: "ES", provinceCode: "ML" }, settings)?.handle, "melilla");
  assert.equal(findThemeZone(zones, { countryCode: "ES", provinceCode: "M" }, settings), null);
});

test("failed or disabled detection keeps original prices", () => {
  assert.equal(findThemeZone(zones, { countryCode: "ES", provinceCode: "GC" }, { enabled: false, zoneHandles: ["canarias"] }), null);
  assert.equal(findThemeZone(zones, { countryCode: null, provinceCode: null }, { enabled: true, zoneHandles: ["canarias"] }), null);
});

test("different shops can keep independent theme territories", () => {
  const shopA = { enabled: true, zoneHandles: ["canarias"] };
  const shopB = { enabled: true, zoneHandles: ["ceuta"] };
  const location = { countryCode: "ES", provinceCode: "GC" };
  assert.equal(findThemeZone(zones, location, shopA)?.handle, "canarias");
  assert.equal(findThemeZone(zones, location, shopB), null);
});

test("theme form stores only available checkout territories", () => {
  const formData = new FormData();
  formData.set("themeEnabled", "on");
  formData.set("theme-zone-canarias", "on");
  formData.set("theme-zone-ceuta", "on");
  const settings = themePriceSettingsFromForm(formData, ["canarias", "ceuta", "melilla"]);
  assert.equal(settings.enabled, true);
  assert.deepEqual(settings.zoneHandles, ["canarias", "ceuta"]);
});

test("theme and checkout territory mismatch is reported", () => {
  const discrepancy = zoneDiscrepancies(
    [
      { handle: "canarias", enabled: true },
      { handle: "ceuta", enabled: false },
      { handle: "melilla", enabled: true },
    ],
    { enabled: true, zoneHandles: ["canarias", "ceuta"] },
  );
  assert.equal(discrepancy.hasDiscrepancy, true);
  assert.deepEqual(discrepancy.onlyTheme, ["ceuta"]);
  assert.deepEqual(discrepancy.onlyCheckout, ["melilla"]);
});

test("spanish and english money strings keep their format", () => {
  assert.equal(parseMoney("121,00 €").amount, 121);
  assert.equal(parseMoney("€121.00").amount, 121);
  assert.equal(formatMoneyLike("121,00 €", 100), "100,00 €");
  assert.equal(formatMoneyLike("€121.00", 100), "€100.00");
});

test("visitor IP is read from proxy headers and never required from the browser", () => {
  const headers = new Headers({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" });
  assert.equal(visitorIpFromHeaders(headers), "203.0.113.10");
  const source = fs.readFileSync(new URL("../extensions/theme-prices/assets/theme-prices.js", import.meta.url), "utf8");
  assert.equal(source.includes("navigator.geolocation"), false);
  assert.equal(source.includes("getCurrentPosition"), false);
});

test("theme app extension and proxy do not change checkout files", () => {
  const embed = fs.readFileSync(new URL("../extensions/theme-prices/blocks/theme-prices.liquid", import.meta.url), "utf8");
  const proxy = fs.readFileSync(new URL("../app/routes/proxy.theme-prices.jsx", import.meta.url), "utf8");
  const page = fs.readFileSync(new URL("../app/routes/app.precios-tema.jsx", import.meta.url), "utf8");
  assert.match(embed, /"target": "body"/);
  assert.match(proxy, /authenticate\.public\.appProxy/);
  assert.match(page, /Activar en mi tema/);
  assert.match(page, /\/precios-tema-embed\.png/);
  assert.match(page, /Solicitar asistencia/);
  assert.equal(fs.existsSync(new URL("../public/precios-tema-embed.png", import.meta.url)), true);
  assert.equal(page.includes("navigator.geolocation"), false);
});
