import assert from "node:assert/strict";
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

function address(zip, provinceCode = null) {
  return { countryCode: "ES", zip, provinceCode };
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

test("Canarias, Ceuta and Melilla match Spanish postcodes", () => {
  assert.equal(findMatchingZone(configuration, address("35001"))?.name, "Canarias");
  assert.equal(findMatchingZone(configuration, address("38001"))?.name, "Canarias");
  assert.equal(findMatchingZone(configuration, address("51001"))?.name, "Ceuta");
  assert.equal(findMatchingZone(configuration, address("52001"))?.name, "Melilla");
  assert.equal(findMatchingZone(configuration, address("28013")), null);
});

test("missing postcode falls back to province", () => {
  assert.equal(findMatchingZone(configuration, address("", "GC"))?.name, "Canarias");
  assert.equal(findMatchingZone(configuration, address(null, "TF"))?.name, "Canarias");
  assert.equal(findMatchingZone(configuration, address("", "CE"))?.name, "Ceuta");
  assert.equal(findMatchingZone(configuration, address("", "ML"))?.name, "Melilla");
  assert.equal(findMatchingZone(configuration, address("", "M")), null);
});

test("disabled zones do not match", () => {
  const settings = defaultSettings();
  settings.zones = settings.zones.map((zone) =>
    zone.handle === "canarias" ? { ...zone, enabled: false } : zone,
  );
  const parsed = parseConfiguration(toFunctionConfiguration(settings));
  assert.equal(findMatchingZone(parsed, address("35001")), null);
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
      billing: address("35001"),
      shipping: address("38001"),
      lines: [],
    }),
  );
  assert.equal(selected.zip, "38001");
});

test("discount falls back to billing address when shipping is missing", () => {
  const selected = readDiscountAddress(
    configuration,
    cart({
      billing: address("35001"),
      shipping: null,
      lines: [],
    }),
  );
  assert.equal(selected.zip, "35001");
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

test("Madrid 28013 keeps the VAT included price", () => {
  const discounts = calculateProductDiscounts(
    configuration,
    cart({
      billing: address("28013"),
      shipping: address("28013"),
      lines: [line({ id: "gid://shopify/CartLine/1", amount: 121 })],
    }),
  );
  assert.deepEqual(discounts, []);
});

for (const [zip, zone] of [
  ["35001", "Canarias"],
  ["38001", "Canarias"],
  ["51001", "Ceuta"],
  ["52001", "Melilla"],
]) {
  test(`${zip} applies Precio sin IVA - ${zone}`, () => {
    const discounts = calculateProductDiscounts(
      configuration,
      cart({
        billing: address(zip),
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
      billing: address("35001"),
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
      billing: address("35001"),
      shipping: address("35001"),
      lines: [line({ id: "gid://shopify/CartLine/1", amount: 100 })],
    }),
  );
  assert.deepEqual(discounts, []);
});

test("shipping discount uses the real shipping address", () => {
  const discounts = calculateShippingDiscounts(configuration, {
    billingAddress: address("28013"),
    deliveryGroups: [
      {
        deliveryAddress: address("28013"),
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
    billingAddress: address("35001"),
    deliveryGroups: [
      {
        deliveryAddress: address("35001"),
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
      billing: address("35001"),
      shipping: address("28013"),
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
      billing: address("28013"),
      shipping: address("51001"),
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
      billing: address("28013"),
      shipping: address("52001"),
      lines: [],
    }),
  });
  assert.deepEqual(errors, []);

  const discounts = calculateProductDiscounts(
    parsed,
    cart({
      billing: address("28013"),
      shipping: address("52001"),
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
        billing: address("35001"),
        shipping: address("28013"),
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
        billing: address("35001"),
        shipping: { countryCode: "ES" },
        lines: [],
      }),
    }),
    [],
  );
});
