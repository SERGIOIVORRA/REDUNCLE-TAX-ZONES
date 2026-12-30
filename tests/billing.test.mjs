import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  billingReturnUrl,
  cancelMonthlySubscription,
  createMonthlySubscription,
  loadBilling,
  syncBillingAccess,
} from "../app/billing.server.js";
import { createAdmin } from "./mock-admin.mjs";

process.env.SHOPIFY_APP_URL = "https://reduncle-tax-zones.onrender.com";
process.env.SHOPIFY_API_KEY = "test-api-key";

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

test("reinstall with a stale validation id still loads the unpaid plan", async () => {
  const shop = createAdmin({
    billingStatus: "NONE",
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });
  shop.state.subscriptionId = null;

  const synced = await syncBillingAccess(shop.admin);
  assert.equal(synced.billing.paid, false);
  assert.equal(synced.billing.label, "sin plan");
  assert.equal(synced.activated, false);
  assert.equal(synced.featureError, undefined);

  const created = await createMonthlySubscription(shop.admin, "reinstall.myshopify.com");
  assert.equal(created.confirmationUrl, "https://admin.shopify.com/charges/confirm");
});

test("unpaid home keeps the settings panel and does not redirect to planes", async () => {
  const layout = fs.readFileSync(new URL("../app/routes/app.jsx", import.meta.url), "utf8");
  const home = fs.readFileSync(new URL("../app/routes/app._index.jsx", import.meta.url), "utf8");
  const planes = fs.readFileSync(new URL("../app/routes/app.planes.jsx", import.meta.url), "utf8");

  assert.equal(layout.includes("redirect(`/app/planes"), false);
  assert.equal(layout.includes("syncBillingAccess"), false);
  assert.equal(planes.includes("export const loader"), true);
  assert.match(planes, /export const loader[\s\S]*loadBilling\(admin\)/);
  assert.match(planes, /export const loader[\s\S]*syncBillingAccess\(admin\)/);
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

test("abandoned pending charge can be retried with a new confirmation", async () => {
  const shop = createAdmin({ billingStatus: "PENDING" });
  const first = await loadBilling(shop.admin);
  assert.equal(first.status, "PENDING");
  assert.equal(first.paid, false);

  const created = await createMonthlySubscription(shop.admin, "retry.myshopify.com");
  assert.equal(shop.state.createdSubscriptions, 1);
  assert.equal(created.confirmationUrl, "https://admin.shopify.com/charges/confirm");
  assert.equal(
    shop.state.lastReturnUrl,
    "https://admin.shopify.com/store/retry/apps/test-api-key/app/planes",
  );

  const billing = await loadBilling(shop.admin);
  assert.equal(billing.paid, false);
  assert.equal(billing.status, "PENDING");
});

test("an old pending charge never hides an active plan or unlocks the app", async () => {
  const shop = createAdmin({
    billingStatus: "NONE",
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });
  shop.state.subscriptions = [
    {
      id: "gid://shopify/AppSubscription/1",
      name: "Plan mensual",
      status: "PENDING",
      test: true,
      createdAt: "2026-12-20T00:00:00Z",
    },
    {
      id: "gid://shopify/AppSubscription/2",
      name: "Plan mensual",
      status: "ACTIVE",
      test: true,
      createdAt: "2026-12-10T00:00:00Z",
    },
  ];
  shop.state.discountActive = false;
  shop.state.validationEnabled = false;

  const billing = await loadBilling(shop.admin);
  const synced = await syncBillingAccess(shop.admin);
  const created = await createMonthlySubscription(shop.admin, "paid.myshopify.com");

  assert.equal(billing.status, "ACTIVE");
  assert.equal(billing.paid, true);
  assert.equal(synced.activated, true);
  assert.equal(created.confirmationUrl, null);
  assert.equal(shop.state.createdSubscriptions, 0);
  assert.equal(shop.state.discountActive, true);
});

test("approving the charge activates the plan", async () => {
  const shop = createAdmin({
    billingStatus: "NONE",
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });
  shop.state.subscriptionId = null;
  shop.state.discountActive = false;
  shop.state.validationEnabled = false;

  await createMonthlySubscription(shop.admin, "approve.myshopify.com");
  shop.state.subscriptions = shop.state.subscriptions.map((item) =>
    item.id === shop.state.subscriptionId ? { ...item, status: "ACTIVE" } : item,
  );
  shop.state.billingStatus = "ACTIVE";

  const synced = await syncBillingAccess(shop.admin);
  assert.equal(synced.billing.paid, true);
  assert.equal(synced.activated, true);
  assert.equal(shop.state.discountActive, true);
  assert.equal(shop.state.validationEnabled, true);
});

test("declining the charge keeps the app unpaid", async () => {
  const shop = createAdmin({
    billingStatus: "NONE",
    existingDiscount: "gid://shopify/DiscountAutomaticNode/11",
    existingValidation: "gid://shopify/Validation/22",
    discountId: "gid://shopify/DiscountAutomaticNode/11",
    validationId: "gid://shopify/Validation/22",
  });
  shop.state.subscriptionId = null;

  await createMonthlySubscription(shop.admin, "decline.myshopify.com");
  shop.state.subscriptions = shop.state.subscriptions.map((item) =>
    item.id === shop.state.subscriptionId ? { ...item, status: "DECLINED" } : item,
  );
  shop.state.billingStatus = "DECLINED";

  const synced = await syncBillingAccess(shop.admin);
  assert.equal(synced.billing.paid, false);
  assert.equal(synced.billing.status, "DECLINED");
  assert.equal(synced.activated, false);
  assert.equal(shop.state.discountActive, false);
  assert.equal(shop.state.validationEnabled, false);
});

test("billing return URL opens Planes inside Shopify admin", () => {
  assert.equal(
    billingReturnUrl("reduncle-tax-zones-shop.myshopify.com"),
    "https://admin.shopify.com/store/reduncle-tax-zones-shop/apps/test-api-key/app/planes",
  );
  assert.equal(billingReturnUrl("reduncle-tax-zones-shop.myshopify.com").includes("onrender.com"), false);
  assert.equal(billingReturnUrl("reduncle-tax-zones-shop.myshopify.com").includes("/auth"), false);

  const planes = fs.readFileSync(new URL("../app/routes/app.planes.jsx", import.meta.url), "utf8");
  assert.match(planes, /PLAN_AMOUNT\} \{PLAN_CURRENCY\} \/ 30 días/);
  assert.match(planes, /Terminar el pago/);
  assert.equal(planes.includes("Identificador"), false);
  assert.match(planes, /Al activar aceptas las/);
  assert.match(planes, /tratamiento de datos/);
});
