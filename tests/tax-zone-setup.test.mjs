import assert from "node:assert/strict";
import test from "node:test";
import {
  ensureTaxZonesReady,
  saveSettings,
  defaultSettings,
  deactivateTaxZoneFeatures,
  loadSettings,
  settingsFromForm,
} from "../app/tax-zones.server.js";
import { createAdmin } from "./mock-admin.mjs";

test("existing Precio sin IVA discount is reused instead of creating another", async () => {
  const shop = createAdmin({
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
  });

  const first = await ensureTaxZonesReady(shop.admin);
  const second = await ensureTaxZonesReady(shop.admin);

  assert.equal(first.discountId, "gid://shopify/DiscountAutomaticNode/11");
  assert.equal(second.discountId, "gid://shopify/DiscountAutomaticNode/11");
  assert.equal(shop.state.createdDiscounts, 0);
});

test("validation is created once and reused when the panel opens again", async () => {
  const shop = createAdmin({
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
  });

  const first = await ensureTaxZonesReady(shop.admin);
  const second = await ensureTaxZonesReady(shop.admin);

  assert.equal(first.validationId, "gid://shopify/Validation/77");
  assert.equal(second.validationId, "gid://shopify/Validation/77");
  assert.equal(shop.state.createdValidations, 1);
  assert.equal(shop.state.updatedValidations.at(-1).blockOnFailure, false);
  assert.equal(shop.state.updatedValidations.at(-1).enable, true);
});

test("new validation is created with blockOnFailure false", async () => {
  const shop = createAdmin({
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
  });

  await ensureTaxZonesReady(shop.admin);
  const createCall = shop.calls.find((call) => call.query.includes("CreateTaxZoneValidation"));
  assert.equal(createCall.variables.validation.blockOnFailure, false);
  assert.equal(createCall.variables.validation.enable, true);
});

test("missing metaobject scopes keep settings readable and skip zone writes", async () => {
  const shop = createAdmin({
    scopes: [
      "write_discounts",
      "read_discounts",
      "write_validations",
      "read_validations",
      "write_metaobjects",
    ],
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });

  const ready = await ensureTaxZonesReady(shop.admin);
  assert.equal(ready.missingScopes, true);
  assert.equal(ready.settings.zones.length > 0, true);

  const saved = await saveSettings(shop.admin, defaultSettings());
  assert.equal(saved.missingScopes, true);
  assert.equal(shop.calls.some((call) => call.query.includes("UpsertTaxZone")), false);
});

test("missing validation scopes keep the panel usable and skip validation writes", async () => {
  const shop = createAdmin({
    scopes: ["write_discounts", "read_discounts"],
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
  });

  const ready = await ensureTaxZonesReady(shop.admin);
  assert.equal(ready.missingScopes, true);
  assert.equal(ready.settings.enabled, true);
  assert.equal(shop.state.createdValidations, 0);

  const saved = await saveSettings(shop.admin, defaultSettings());
  assert.equal(saved.missingScopes, true);
  assert.equal(shop.state.createdValidations, 0);
});

test("unchecking Canarias persists after save and reload", async () => {
  const shop = createAdmin({
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });

  const settings = defaultSettings();
  settings.zones = settings.zones.map((zone) =>
    zone.handle === "canarias" ? { ...zone, enabled: false } : zone,
  );

  const saved = await saveSettings(shop.admin, settings);
  const reloaded = await loadSettings(shop.admin);
  const canarias = reloaded.settings.zones.find((zone) => zone.handle === "canarias");

  assert.equal(saved.settings.zones.find((zone) => zone.handle === "canarias").enabled, false);
  assert.equal(canarias.enabled, false);
  assert.equal(
    shop.state.discountConfiguration.zones.find((zone) => zone.name === "Canarias").enabled,
    false,
  );
  assert.equal(
    shop.calls.some((call) => call.query.includes("SetFunctionConfiguration")),
    true,
  );
});

test("each default zone can be turned off and on", async () => {
  const shop = createAdmin({
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });

  for (const handle of ["canarias", "ceuta", "melilla"]) {
    const off = defaultSettings();
    off.zones = off.zones.map((zone) =>
      zone.handle === handle ? { ...zone, enabled: false } : zone,
    );
    await saveSettings(shop.admin, off);
    let reloaded = await loadSettings(shop.admin);
    assert.equal(reloaded.settings.zones.find((zone) => zone.handle === handle).enabled, false);

    const on = defaultSettings();
    await saveSettings(shop.admin, on);
    reloaded = await loadSettings(shop.admin);
    assert.equal(reloaded.settings.zones.find((zone) => zone.handle === handle).enabled, true);
  }
});

test("custom zones can be edited and deleted", async () => {
  const shop = createAdmin({
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });

  const created = defaultSettings();
  created.zones.push({
    handle: "custom-andorra",
    name: "Andorra",
    countryCode: "AD",
    postalPrefixes: [],
    postalCodes: [],
    provinceCodes: ["07"],
    enabled: true,
  });
  await saveSettings(shop.admin, created);

  const formData = new FormData();
  formData.set("enabled", "on");
  formData.set("pricesIncludeVat", "on");
  formData.set("adjustShipping", "on");
  formData.set("defaultVatRate", "21");
  formData.set("zone-canarias", "on");
  formData.set("zone-ceuta", "on");
  formData.set("zone-melilla", "on");
  formData.set(
    "savedCustomZones",
    JSON.stringify(created.zones.filter((zone) => zone.handle === "custom-andorra")),
  );
  formData.set("zone-custom-andorra", "on");
  formData.set("name-custom-andorra", "Andorra editada");
  formData.set("country-custom-andorra", "AD");
  formData.set("provinces-custom-andorra", "08");
  await saveSettings(shop.admin, settingsFromForm(formData));

  let reloaded = await loadSettings(shop.admin);
  assert.equal(reloaded.settings.zones.find((zone) => zone.handle === "custom-andorra").name, "Andorra editada");

  formData.set("delete-custom-andorra", "on");
  await saveSettings(shop.admin, settingsFromForm(formData));
  reloaded = await loadSettings(shop.admin);
  assert.equal(reloaded.settings.zones.some((zone) => zone.handle === "custom-andorra"), false);
});

test("save fails when Shopify userErrors are returned", async () => {
  const shop = createAdmin({
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });
  const original = shop.admin.graphql;
  shop.admin.graphql = async (query, options) => {
    if (query.includes("UpsertTaxZone")) {
      return {
        json: async () => ({
          data: {
            metaobjectUpsert: {
              metaobject: null,
              userErrors: [{ message: "Value is invalid" }],
            },
          },
          errors: [],
        }),
      };
    }
    return original(query, options);
  };

  await assert.rejects(() => saveSettings(shop.admin, defaultSettings()), /Value is invalid/);
});

test("without a plan the discount and validation stay deactivated", async () => {
  const shop = createAdmin({
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });

  await deactivateTaxZoneFeatures(shop.admin);
  assert.equal(shop.state.discountActive, false);
  assert.equal(shop.state.validationEnabled, false);
  assert.equal(shop.state.updatedValidations.at(-1).blockOnFailure, false);
});

test("a stale validation id is treated as already deactivated", async () => {
  const shop = createAdmin({
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });

  const ready = await deactivateTaxZoneFeatures(shop.admin);
  assert.equal(shop.state.discountActive, false);
  assert.equal(ready.validationId, null);
  assert.equal(shop.state.validationId, null);
  assert.equal(
    shop.calls.some((call) => call.query.includes("SetValidationEnabled")),
    false,
  );
});

test("saving with a stale validation id recreates the live validation", async () => {
  const shop = createAdmin({
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });

  const saved = await saveSettings(shop.admin, defaultSettings());
  assert.equal(saved.validationId, "gid://shopify/Validation/77");
  assert.equal(shop.state.createdValidations, 1);
  assert.equal(shop.state.validationId, "gid://shopify/Validation/77");
});
