import assert from "node:assert/strict";
import test from "node:test";
import {
  ensureTaxZonesReady,
  saveSettings,
  defaultSettings,
} from "../app/tax-zones.server.js";

function jsonResponse(data, errors = []) {
  return {
    json: async () => ({ data, errors }),
  };
}

function createAdmin({
  scopes = ["write_discounts", "read_discounts", "write_validations", "read_validations"],
  discountId = null,
  validationId = null,
  existingDiscount = null,
  existingValidation = null,
} = {}) {
  const calls = [];
  const state = {
    discountId,
    validationId,
    existingDiscount,
    existingValidation,
    createdDiscounts: 0,
    createdValidations: 0,
    updatedValidations: [],
  };

  return {
    calls,
    state,
    admin: {
      graphql: async (query, options = {}) => {
        calls.push({ query, variables: options.variables });

        if (query.includes("TaxZoneSettings")) {
          return jsonResponse({
            shop: {
              id: "gid://shopify/Shop/1",
              discountIdApp: state.discountId ? { value: state.discountId } : null,
              discountIdLegacy: null,
              validationIdApp: state.validationId ? { value: state.validationId } : null,
              validationIdLegacy: null,
              settingsApp: { jsonValue: defaultSettings() },
              settingsLegacy: null,
            },
            currentAppInstallation: {
              accessScopes: scopes.map((handle) => ({ handle })),
            },
          });
        }

        if (query.includes("TaxZoneMetaobjects")) {
          return jsonResponse({ metaobjects: { nodes: [] } });
        }

        if (query.includes("ExistingTaxZoneDiscount")) {
          return jsonResponse({
            discountNodes: {
              nodes: state.existingDiscount
                ? [
                    {
                      id: state.existingDiscount,
                      discount: {
                        title: "Precio sin IVA",
                        discountId: state.existingDiscount,
                        status: "ACTIVE",
                      },
                    },
                  ]
                : [],
            },
          });
        }

        if (query.includes("ExistingTaxZoneValidations")) {
          if (!scopes.includes("read_validations") && !scopes.includes("write_validations")) {
            return jsonResponse(null, [{ message: "Access denied for validations field." }]);
          }
          return jsonResponse({
            validations: {
              nodes: state.existingValidation
                ? [{ id: state.existingValidation, title: "Direcciones de zona fiscal", enabled: true, blockOnFailure: false }]
                : [],
            },
          });
        }

        if (query.includes("UpsertTaxZone")) {
          return jsonResponse({
            metaobjectUpsert: { metaobject: { id: "gid://shopify/Metaobject/1", handle: "canarias" }, userErrors: [] },
          });
        }

        if (query.includes("UpdateTaxZoneDiscount")) {
          return jsonResponse({
            discountAutomaticAppUpdate: {
              automaticAppDiscount: { discountId: options.variables.id },
              userErrors: [],
            },
          });
        }

        if (query.includes("CreateTaxZoneDiscount")) {
          state.createdDiscounts += 1;
          state.existingDiscount = "gid://shopify/DiscountAutomaticNode/99";
          return jsonResponse({
            discountAutomaticAppCreate: {
              automaticAppDiscount: { discountId: state.existingDiscount },
              userErrors: [],
            },
          });
        }

        if (query.includes("UpdateTaxZoneValidation")) {
          state.updatedValidations.push(options.variables.validation);
          return jsonResponse({
            validationUpdate: {
              validation: { id: options.variables.id },
              userErrors: [],
            },
          });
        }

        if (query.includes("CreateTaxZoneValidation")) {
          state.createdValidations += 1;
          state.existingValidation = "gid://shopify/Validation/77";
          return jsonResponse({
            validationCreate: {
              validation: { id: state.existingValidation },
              userErrors: [],
            },
          });
        }

        if (query.includes("SaveTaxZoneSettings")) {
          for (const metafield of options.variables.metafields) {
            if (metafield.key === "tax_zone_discount_id") state.discountId = metafield.value;
            if (metafield.key === "tax_zone_validation_id") state.validationId = metafield.value;
          }
          return jsonResponse({ metafieldsSet: { userErrors: [] } });
        }

        throw new Error(`Unhandled query: ${query}`);
      },
    },
  };
}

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
