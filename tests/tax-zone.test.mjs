import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  calculateProductDiscounts,
  calculateShippingDiscounts,
  findMatchingZone,
  parseConfiguration,
  readDiscountAddress,
  vatIncludedAmount,
} from "../extensions/tax-zone-discount/src/tax-zone.js";
import { validateTaxZoneAddresses } from "../extensions/tax-zone-validation/src/tax-zone.js";
import {
  defaultSettings,
  settingsFromForm,
  toFunctionConfiguration,
} from "../app/tax-zones.server.js";

const configuration = parseConfiguration(toFunctionConfiguration(defaultSettings()));

function address(provinceCode, countryCode = "ES") {
  return { countryCode, provinceCode };
}

function line({ id, amount, quantity = 1, vatRate = null, excluded = false }) {
  return {
    id,
    quantity,
    cost: { subtotalAmount: { amount: String(amount) } },
    merchandise: {
      product: {
        vatRate: vatRate == null ? null : { jsonValue: vatRate },
        excludeTaxZone: { jsonValue: excluded },
      },
    },
  };
}

function cart({ billing, shipping, lines }) {
  return {
    billingAddress: billing,
    deliveryGroups: shipping ? [{ deliveryAddress: shipping, deliveryOptions: [] }] : [],
    lines,
  };
}

test("121 euros with 21% VAT become 21 euros of discount", () => {
  assert.equal(vatIncludedAmount(121, 21), 21);
  assert.equal(vatIncludedAmount(110, 10), 10);
  assert.equal(vatIncludedAmount(12.1, 21), 2.1);
});

test("GC, TF, CE and ML match with zip absent", () => {
  assert.equal(findMatchingZone(configuration, address("GC"))?.name, "Canarias");
  assert.equal(findMatchingZone(configuration, address("TF"))?.name, "Canarias");
  assert.equal(findMatchingZone(configuration, address("CE"))?.name, "Ceuta");
  assert.equal(findMatchingZone(configuration, address("ML"))?.name, "Melilla");
  assert.equal(findMatchingZone(configuration, address("M")), null);
});

test("Madrid without zip keeps the VAT included price", () => {
  const discounts = calculateProductDiscounts(
    configuration,
    cart({
      billing: address("M"),
      shipping: address("M"),
      lines: [line({ id: "gid://shopify/CartLine/1", amount: 121 })],
    }),
  );
  assert.deepEqual(discounts, []);
});

test("missing province gives neither discount nor block", () => {
  const incomplete = { countryCode: "ES" };
  assert.equal(findMatchingZone(configuration, incomplete), null);
  assert.deepEqual(
    calculateProductDiscounts(
      configuration,
      cart({
        billing: incomplete,
        shipping: incomplete,
        lines: [line({ id: "gid://shopify/CartLine/1", amount: 121 })],
      }),
    ),
    [],
  );
  assert.deepEqual(
    validateTaxZoneAddresses({
      configuration,
      buyerJourneyStep: "CHECKOUT_COMPLETION",
      cart: cart({
        billing: address("GC"),
        shipping: incomplete,
        lines: [],
      }),
    }),
    [],
  );
});

test("disabled zones do not match", () => {
  const settings = defaultSettings();
  settings.zones = settings.zones.map((zone) =>
    zone.handle === "canarias" ? { ...zone, enabled: false } : zone,
  );
  const parsed = parseConfiguration(toFunctionConfiguration(settings));
  assert.equal(findMatchingZone(parsed, address("GC")), null);
});

test("custom zone from the form is stored by province", () => {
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
  formData.set("customProvinces", "07");

  const settings = settingsFromForm(formData);
  assert.equal(settings.zones.at(-1).name, "Andorra");
  assert.equal(settings.zones.at(-1).countryCode, "AD");
  assert.deepEqual(settings.zones.at(-1).provinceCodes, ["07"]);

  const parsed = parseConfiguration(toFunctionConfiguration(settings));
  assert.equal(findMatchingZone(parsed, address("07", "AD"))?.name, "Andorra");
});

test("a saved postal-only custom zone stays stored and inactive", () => {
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
    JSON.stringify([
      {
        handle: "custom-andorra",
        name: "Andorra",
        countryCode: "AD",
        postalPrefixes: ["AD"],
        postalCodes: [],
        provinceCodes: [],
        enabled: true,
      },
    ]),
  );
  formData.set("zone-custom-andorra", "on");
  formData.set("name-custom-andorra", "Andorra");
  formData.set("country-custom-andorra", "AD");

  const settings = settingsFromForm(formData);
  const zone = settings.zones.find((item) => item.handle === "custom-andorra");
  assert.equal(zone.name, "Andorra");
  assert.deepEqual(zone.postalPrefixes, ["AD"]);
  assert.equal(zone.enabled, false);
  assert.equal(zone.needsProvince, true);
});

test("unchecked Canarias stays disabled in the form settings", () => {
  const formData = new FormData();
  formData.set("enabled", "on");
  formData.set("pricesIncludeVat", "on");
  formData.set("adjustShipping", "on");
  formData.set("defaultVatRate", "21");
  formData.set("zone-ceuta", "on");
  formData.set("zone-melilla", "on");

  const settings = settingsFromForm(formData);
  assert.equal(settings.zones.find((zone) => zone.handle === "canarias").enabled, false);
});

test("discount uses shipping address when it is present", () => {
  const selected = readDiscountAddress(
    configuration,
    cart({
      billing: address("GC"),
      shipping: address("TF"),
      lines: [],
    }),
  );
  assert.equal(selected.provinceCode, "TF");
});

test("discount falls back to billing address when shipping is missing", () => {
  const selected = readDiscountAddress(
    configuration,
    cart({
      billing: address("GC"),
      shipping: null,
      lines: [],
    }),
  );
  assert.equal(selected.provinceCode, "GC");
});

test("no address means no discount", () => {
  const discounts = calculateProductDiscounts(
    configuration,
    cart({
      billing: null,
      shipping: null,
      lines: [line({ id: "gid://shopify/CartLine/1", amount: 121 })],
    }),
  );
  assert.deepEqual(discounts, []);
});

for (const [province, zone] of [
  ["GC", "Canarias"],
  ["TF", "Canarias"],
  ["CE", "Ceuta"],
  ["ML", "Melilla"],
]) {
  test(`${province} applies Precio sin IVA - ${zone}`, () => {
    const discounts = calculateProductDiscounts(
      configuration,
      cart({
        billing: address(province),
        shipping: null,
        lines: [line({ id: "gid://shopify/CartLine/1", amount: 121 })],
      }),
    );
    assert.equal(discounts.length, 1);
    assert.equal(discounts[0].amount, 21);
    assert.equal(discounts[0].message, `Precio sin IVA - ${zone}`);
  });
}

test("several products and quantities discount each line subtotal", () => {
  const discounts = calculateProductDiscounts(
    configuration,
    cart({
      billing: address("GC"),
      shipping: null,
      lines: [
        line({ id: "gid://shopify/CartLine/1", amount: 121, quantity: 1 }),
        line({ id: "gid://shopify/CartLine/2", amount: 242, quantity: 2 }),
      ],
    }),
  );
  assert.equal(discounts.length, 2);
  assert.equal(discounts[0].amount, 21);
  assert.equal(discounts[1].amount, 42);
  assert.equal(discounts[1].quantity, 2);
});

test("tax excluded prices do not receive a discount", () => {
  const settings = defaultSettings();
  settings.pricesIncludeVat = false;
  const parsed = parseConfiguration(toFunctionConfiguration(settings));
  const discounts = calculateProductDiscounts(
    parsed,
    cart({
      billing: address("GC"),
      shipping: address("GC"),
      lines: [line({ id: "gid://shopify/CartLine/1", amount: 100 })],
    }),
  );
  assert.deepEqual(discounts, []);
});

test("shipping discount uses the real shipping address", () => {
  const discounts = calculateShippingDiscounts(configuration, {
    billingAddress: address("M"),
    deliveryGroups: [
      {
        deliveryAddress: address("M"),
        deliveryOptions: [
          {
            handle: "standard",
            deliveryMethodType: "SHIPPING",
            cost: { amount: "12.10" },
          },
        ],
      },
    ],
  });
  assert.deepEqual(discounts, []);
});

test("shipping to Canarias discounts the VAT included shipping price", () => {
  const discounts = calculateShippingDiscounts(configuration, {
    billingAddress: address("GC"),
    deliveryGroups: [
      {
        deliveryAddress: address("GC"),
        deliveryOptions: [
          {
            handle: "standard",
            deliveryMethodType: "SHIPPING",
            cost: { amount: "12.10" },
          },
        ],
      },
    ],
  });
  assert.equal(discounts.length, 1);
  assert.equal(discounts[0].amount, 2.1);
  assert.equal(discounts[0].message, "Precio sin IVA - Canarias");
});

test("billing in a tax-free zone and shipping outside is blocked", () => {
  const errors = validateTaxZoneAddresses({
    configuration,
    buyerJourneyStep: "CHECKOUT_COMPLETION",
    cart: cart({
      billing: address("GC"),
      shipping: address("M"),
      lines: [],
    }),
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /facturación está en una zona sin IVA/i);
});

test("shipping in a tax-free zone and billing outside is blocked by default", () => {
  const errors = validateTaxZoneAddresses({
    configuration,
    buyerJourneyStep: "CHECKOUT_INTERACTION",
    cart: cart({
      billing: address("M"),
      shipping: address("CE"),
      lines: [],
    }),
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /Usa la misma dirección/i);
});

test("merchant can allow shipping to a tax-free zone with billing outside", () => {
  const settings = defaultSettings();
  settings.allowDifferentAddresses = true;
  const parsed = parseConfiguration(toFunctionConfiguration(settings));
  const errors = validateTaxZoneAddresses({
    configuration: parsed,
    buyerJourneyStep: "CHECKOUT_COMPLETION",
    cart: cart({
      billing: address("M"),
      shipping: address("ML"),
      lines: [],
    }),
  });
  assert.deepEqual(errors, []);

  const discounts = calculateProductDiscounts(
    parsed,
    cart({
      billing: address("M"),
      shipping: address("ML"),
      lines: [line({ id: "gid://shopify/CartLine/1", amount: 121 })],
    }),
  );
  assert.deepEqual(discounts, []);
});

test("cart and incomplete checkout are not blocked", () => {
  assert.deepEqual(
    validateTaxZoneAddresses({
      configuration,
      buyerJourneyStep: "CART_INTERACTION",
      cart: cart({
        billing: address("GC"),
        shipping: address("M"),
        lines: [],
      }),
    }),
    [],
  );

  assert.deepEqual(
    validateTaxZoneAddresses({
      configuration,
      buyerJourneyStep: "CHECKOUT_INTERACTION",
      cart: cart({
        billing: address("GC"),
        shipping: { countryCode: "ES" },
        lines: [],
      }),
    }),
    [],
  );
});

test("function queries do not request zip or other protected address fields", () => {
  const files = [
    "../extensions/tax-zone-discount/src/cart_lines_discounts_generate_run.graphql",
    "../extensions/tax-zone-discount/src/cart_delivery_options_discounts_generate_run.graphql",
    "../extensions/tax-zone-validation/src/cart_validations_generate_run.graphql",
  ];

  for (const file of files) {
    const source = fs.readFileSync(new URL(file, import.meta.url), "utf8");
    assert.equal(/\bzip\b/.test(source), false, file);
    assert.equal(/\baddress1\b/.test(source), false, file);
    assert.equal(/\baddress2\b/.test(source), false, file);
    assert.equal(/\bcity\b/.test(source), false, file);
    assert.equal(/\bphone\b/.test(source), false, file);
    assert.match(source, /countryCode/);
    assert.match(source, /provinceCode/);
  }
});
