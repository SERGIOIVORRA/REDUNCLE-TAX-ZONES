import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  cancelMonthlySubscription,
  createMonthlySubscription,
  loadBilling,
  syncBillingAccess,
} from "../app/billing.server.js";
import { createAdmin } from "./mock-admin.mjs";

process.env.SHOPIFY_APP_URL = "https://reduncle-tax-zones.onrender.com";

test("no plan is not paid and deactivates checkout features", async () => {
  const shop = createAdmin({
    billingStatus: "NONE",
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });
  shop.state.subscriptionId = null;

  const billing = await loadBilling(shop.admin);
  const synced = await syncBillingAccess(shop.admin);

  assert.equal(billing.paid, false);
  assert.equal(billing.label, "sin plan");
  assert.equal(synced.activated, false);
  assert.equal(shop.state.discountActive, false);
  assert.equal(shop.state.validationEnabled, false);
  assert.equal(shop.state.createdDiscounts, 0);
});

test("pending, cancelled and frozen plans stay unpaid", async () => {
  for (const status of ["PENDING", "CANCELLED", "FROZEN"]) {
    const shop = createAdmin({ billingStatus: status });
    const billing = await loadBilling(shop.admin);
    assert.equal(billing.paid, false);
    assert.equal(billing.status, status);
  }
});

test("active plan reactivates the existing discount and validation", async () => {
  const shop = createAdmin({
    billingStatus: "ACTIVE",
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });
  shop.state.discountActive = false;
  shop.state.validationEnabled = false;

  const synced = await syncBillingAccess(shop.admin);
  assert.equal(synced.activated, true);
  assert.equal(shop.state.discountActive, true);
  assert.equal(shop.state.validationEnabled, true);
  assert.equal(shop.state.createdDiscounts, 0);
  assert.equal(shop.state.createdValidations, 0);
});

test("development stores create a test charge and live stores do not", async () => {
  const development = createAdmin({ billingStatus: "NONE", partnerDevelopment: true });
  development.state.subscriptionId = null;
  await createMonthlySubscription(development.admin, "dev.myshopify.com");
  assert.equal(development.state.lastSubscriptionTest, true);

  const live = createAdmin({ billingStatus: "NONE", partnerDevelopment: false });
  live.state.subscriptionId = null;
  await createMonthlySubscription(live.admin, "live.myshopify.com");
  assert.equal(live.state.lastSubscriptionTest, false);
});

test("cancelling an active plan deactivates features after Shopify confirms", async () => {
  const shop = createAdmin({
    billingStatus: "ACTIVE",
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });

  await cancelMonthlySubscription(shop.admin);
  const synced = await syncBillingAccess(shop.admin);
  assert.equal(synced.billing.status, "CANCELLED");
  assert.equal(shop.state.discountActive, false);
  assert.equal(shop.state.validationEnabled, false);
});

test("Shopify billing errors do not activate the app", async () => {
  const shop = createAdmin({
    billingError: true,
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });

  await assert.rejects(() => syncBillingAccess(shop.admin), /Shopify unavailable/);
  assert.equal(shop.state.discountActive, true);
  assert.equal(shop.state.createdDiscounts, 0);
});

test("reinstall without a subscription asks for the plan again", async () => {
  const shop = createAdmin({ billingStatus: "NONE" });
  shop.state.subscriptionId = null;
  const billing = await loadBilling(shop.admin);
  assert.equal(billing.paid, false);
  assert.equal(billing.subscription, null);
});

test("unpaid home keeps the settings panel and does not redirect to planes", async () => {
  const layout = fs.readFileSync(new URL("../app/routes/app.jsx", import.meta.url), "utf8");
  const home = fs.readFileSync(new URL("../app/routes/app._index.jsx", import.meta.url), "utf8");

  assert.equal(layout.includes("redirect(`/app/planes"), false);
  assert.equal(home.includes("settings && !locked"), false);
  assert.match(home, /\{settings \? \(/);
  assert.match(home, /Sin un plan activo no se pueden guardar los ajustes/);

  const shop = createAdmin({
    billingStatus: "NONE",
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });
  shop.state.subscriptionId = null;
  const synced = await syncBillingAccess(shop.admin);
  assert.equal(synced.activated, false);
  assert.ok(synced.ready.settings);
  assert.equal(shop.state.discountActive, false);
  assert.equal(shop.state.validationEnabled, false);
});
