import { defaultSettings } from "../app/tax-zones.server.js";

function jsonResponse(data, errors = []) {
  return {
    json: async () => ({ data, errors }),
  };
}

function zoneNode(zone) {
  return {
    id: zone.id || `gid://shopify/Metaobject/${zone.handle}`,
    handle: zone.handle,
    name: { value: zone.name },
    countryCode: { value: zone.countryCode },
    postalPrefixes: { jsonValue: zone.postalPrefixes || [] },
    postalCodes: { jsonValue: zone.postalCodes || [] },
    provinceCodes: { jsonValue: zone.provinceCodes || [] },
    enabled: { jsonValue: zone.enabled === true, value: zone.enabled === true ? "true" : "false" },
  };
}

export function createAdmin({
  scopes = [
    "write_discounts",
    "read_discounts",
    "write_validations",
    "read_validations",
    "write_metaobjects",
    "read_metaobjects",
  ],
  discountId = null,
  validationId = null,
  existingDiscount = null,
  existingValidation = null,
  settings = defaultSettings(),
  billingStatus = "ACTIVE",
  partnerDevelopment = true,
  billingError = false,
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
    discountActive: Boolean(existingDiscount || discountId),
    validationEnabled: Boolean(existingValidation || validationId),
    settings: structuredClone(settings),
    zones: (settings.zones || []).map((zone) => ({ ...zone })),
    discountConfiguration: null,
    validationConfiguration: null,
    billingStatus,
    partnerDevelopment,
    billingError,
    createdSubscriptions: 0,
    cancelledSubscriptions: 0,
    lastSubscriptionTest: null,
    lastReturnUrl: null,
    subscriptionSeq: 1,
    subscriptionId: billingStatus === "NONE" ? null : "gid://shopify/AppSubscription/1",
    subscriptions:
      billingStatus === "NONE"
        ? []
        : [
            {
              id: "gid://shopify/AppSubscription/1",
              name: "Plan mensual",
              status: billingStatus,
              test: partnerDevelopment,
              createdAt: "2026-12-01T00:00:00Z",
            },
          ],
  };

  return {
    calls,
    state,
    admin: {
      graphql: async (query, options = {}) => {
        calls.push({ query, variables: options.variables });

        if (query.includes("BillingState")) {
          if (state.billingError) {
            return jsonResponse(null, [{ message: "Shopify unavailable" }]);
          }
          const subscriptions = state.subscriptions || [];
          return jsonResponse({
            shop: {
              id: "gid://shopify/Shop/1",
              plan: {
                partnerDevelopment: state.partnerDevelopment,
                publicDisplayName: state.partnerDevelopment ? "Development" : "Basic",
              },
            },
            currentAppInstallation: {
              id: "gid://shopify/AppInstallation/1",
              activeSubscriptions: subscriptions.filter((item) => item.status === "ACTIVE"),
              allSubscriptions: { nodes: subscriptions },
            },
          });
        }

        if (query.includes("CreateMonthlyPlan")) {
          state.createdSubscriptions += 1;
          state.subscriptionSeq += 1;
          state.lastSubscriptionTest = options.variables.test;
          state.lastReturnUrl = options.variables.returnUrl;
          state.billingStatus = "PENDING";
          state.subscriptionId = `gid://shopify/AppSubscription/${state.subscriptionSeq}`;
          state.subscriptions = [
            ...(state.subscriptions || []),
            {
              id: state.subscriptionId,
              name: "Plan mensual",
              status: "PENDING",
              test: options.variables.test === true,
              createdAt: `2026-12-${String(10 + state.createdSubscriptions).padStart(2, "0")}T00:00:00Z`,
            },
          ];
          return jsonResponse({
            appSubscriptionCreate: {
              confirmationUrl: "https://admin.shopify.com/charges/confirm",
              appSubscription: {
                id: state.subscriptionId,
                name: "Plan mensual",
                status: "PENDING",
              },
              userErrors: [],
            },
          });
        }

        if (query.includes("CancelMonthlyPlan")) {
          state.cancelledSubscriptions += 1;
          state.billingStatus = "CANCELLED";
          state.subscriptions = (state.subscriptions || []).map((item) =>
            item.id === options.variables.id ? { ...item, status: "CANCELLED" } : item,
          );
          return jsonResponse({
            appSubscriptionCancel: {
              appSubscription: { id: options.variables.id, status: "CANCELLED" },
              userErrors: [],
            },
          });
        }

        if (query.includes("SaveTaxZoneSettings")) {
          for (const metafield of options.variables.metafields) {
            if (metafield.key === "tax_zone_discount_id") state.discountId = metafield.value;
            if (metafield.key === "tax_zone_validation_id") state.validationId = metafield.value;
            if (metafield.key === "tax_zone_settings") {
              state.settings = JSON.parse(metafield.value);
            }
          }
          return jsonResponse({ metafieldsSet: { userErrors: [] } });
        }

        if (query.includes("ClearCheckoutIds")) {
          for (const metafield of options.variables.metafields || []) {
            if (metafield.key === "tax_zone_discount_id") state.discountId = null;
            if (metafield.key === "tax_zone_validation_id") state.validationId = null;
          }
          return jsonResponse({ metafieldsDelete: { userErrors: [] } });
        }

        if (query.includes("TaxZoneSettings")) {
          return jsonResponse({
            shop: {
              id: "gid://shopify/Shop/1",
              discountIdApp: state.discountId ? { value: state.discountId } : null,
              discountIdLegacy: null,
              validationIdApp: state.validationId ? { value: state.validationId } : null,
              validationIdLegacy: null,
              settingsApp: { jsonValue: state.settings },
              settingsLegacy: null,
            },
            currentAppInstallation: {
              accessScopes: scopes.map((handle) => ({ handle })),
            },
          });
        }

        if (query.includes("TaxZoneMetaobjects")) {
          if (!scopes.includes("read_metaobjects")) {
            return jsonResponse(null, [{ message: "Access denied for metaobjects field." }]);
          }
          return jsonResponse({
            metaobjects: { nodes: state.zones.map((zone) => zoneNode(zone)) },
          });
        }

        if (query.includes("DiscountNodeId")) {
          const id = options.variables.id;
          if (state.existingDiscount === id || state.discountId === id) {
            return jsonResponse({
              discountNode: {
                id,
                discount: {
                  title: "Precio sin IVA",
                  status: state.discountActive ? "ACTIVE" : "EXPIRED",
                  discountId: id,
                },
              },
            });
          }
          return jsonResponse({ discountNode: null });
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
                        status: state.discountActive ? "ACTIVE" : "EXPIRED",
                      },
                    },
                  ]
                : [],
            },
          });
        }

        if (query.includes("ValidationNodeId")) {
          const id = options.variables.id;
          if (state.existingValidation === id) {
            return jsonResponse({
              validation: {
                id,
                title: "Direcciones de zona fiscal",
                enabled: state.validationEnabled,
              },
            });
          }
          return jsonResponse({ validation: null });
        }

        if (query.includes("ExistingTaxZoneValidations")) {
          if (!scopes.includes("read_validations") && !scopes.includes("write_validations")) {
            return jsonResponse(null, [{ message: "Access denied for validations field." }]);
          }
          return jsonResponse({
            validations: {
              nodes: state.existingValidation
                ? [{
                    id: state.existingValidation,
                    title: "Direcciones de zona fiscal",
                    enabled: state.validationEnabled,
                    blockOnFailure: false,
                  }]
                : [],
            },
          });
        }

        if (query.includes("UpsertTaxZone")) {
          const handle = options.variables.handle.handle;
          const values = options.variables.values;
          const enabled = values.enabled === true || values.enabled === "true";
          const next = {
            handle,
            name: values.name,
            countryCode: values.country_code,
            postalPrefixes: JSON.parse(values.postal_prefixes || "[]"),
            postalCodes: JSON.parse(values.postal_codes || "[]"),
            provinceCodes: JSON.parse(values.province_codes || "[]"),
            enabled,
          };
          const index = state.zones.findIndex((zone) => zone.handle === handle);
          if (index >= 0) state.zones[index] = next;
          else state.zones.push(next);
          return jsonResponse({
            metaobjectUpsert: {
              metaobject: zoneNode(next),
              userErrors: [],
            },
          });
        }

        if (query.includes("DeleteTaxZone")) {
          const id = options.variables.id;
          state.zones = state.zones.filter(
            (zone) => (zone.id || `gid://shopify/Metaobject/${zone.handle}`) !== id,
          );
          return jsonResponse({
            metaobjectDelete: { deletedId: id, userErrors: [] },
          });
        }

        if (query.includes("SetFunctionConfiguration")) {
          const metafield = options.variables.metafields[0];
          const configuration = JSON.parse(metafield.value);
          if (String(metafield.ownerId).includes("Validation")) {
            state.validationConfiguration = configuration;
          } else {
            state.discountConfiguration = configuration;
          }
          return jsonResponse({
            metafieldsSet: { metafields: [{ id: "gid://shopify/Metafield/1" }], userErrors: [] },
          });
        }

        if (query.includes("ReadFunctionConfiguration")) {
          return jsonResponse({
            discountNode: options.variables.includeDiscount
              ? {
                  id: options.variables.discountId,
                  metafield: state.discountConfiguration
                    ? { jsonValue: state.discountConfiguration }
                    : null,
                }
              : null,
            validation: options.variables.includeValidation
              ? {
                  id: options.variables.validationId,
                  enabled: state.validationEnabled,
                  metafield: state.validationConfiguration
                    ? { jsonValue: state.validationConfiguration }
                    : null,
                }
              : null,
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
          state.discountActive = true;
          return jsonResponse({
            discountAutomaticAppCreate: {
              automaticAppDiscount: { discountId: state.existingDiscount },
              userErrors: [],
            },
          });
        }

        if (query.includes("UpdateTaxZoneValidation") || query.includes("SetValidationEnabled")) {
          if (options.variables.id !== state.existingValidation) {
            return jsonResponse({
              validationUpdate: {
                validation: null,
                userErrors: [{ message: "Extension not found.", code: "NOT_FOUND" }],
              },
            });
          }
          state.updatedValidations.push(options.variables.validation);
          if (typeof options.variables.validation.enable === "boolean") {
            state.validationEnabled = options.variables.validation.enable;
          }
          return jsonResponse({
            validationUpdate: {
              validation: {
                id: options.variables.id,
                enabled: state.validationEnabled,
                blockOnFailure: false,
              },
              userErrors: [],
            },
          });
        }

        if (query.includes("CreateTaxZoneValidation")) {
          state.createdValidations += 1;
          state.existingValidation = "gid://shopify/Validation/77";
          state.validationEnabled = options.variables.validation.enable !== false;
          return jsonResponse({
            validationCreate: {
              validation: { id: state.existingValidation },
              userErrors: [],
            },
          });
        }

        if (query.includes("ActivateDiscount")) {
          state.discountActive = true;
          return jsonResponse({
            discountAutomaticActivate: {
              automaticDiscountNode: { id: options.variables.id },
              userErrors: [],
            },
          });
        }

        if (query.includes("DeactivateDiscount")) {
          state.discountActive = false;
          return jsonResponse({
            discountAutomaticDeactivate: {
              automaticDiscountNode: { id: options.variables.id },
              userErrors: [],
            },
          });
        }

        throw new Error(`Unhandled query: ${query}`);
      },
    },
  };
}
