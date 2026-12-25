import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { importAppModule } from "./helpers.mjs";

process.env.NODE_ENV = "test";
process.env.SHOPIFY_API_SECRET = "test-api-secret";

const { readVerifiedWebhook, verifyShopifyHmac } = await importAppModule(
  "./app/webhook-hmac.server.js",
);

function sign(body, secret = "test-api-secret") {
  return crypto.createHmac("sha256", secret).update(body, "utf8").digest("base64");
}

test("accepts a webhook with a valid HMAC", async () => {
  const body = JSON.stringify({ shop_id: 1, shop_domain: "demo.myshopify.com" });
  const request = new Request("https://example.com/webhooks/compliance", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Hmac-Sha256": sign(body),
      "X-Shopify-Topic": "shop/redact",
      "X-Shopify-Shop-Domain": "demo.myshopify.com",
    },
    body,
  });

  const result = await readVerifiedWebhook(request);
  assert.equal(result.ok, true);
  assert.equal(result.shop, "demo.myshopify.com");
});

test("returns 401 when the webhook HMAC is invalid", async () => {
  const body = JSON.stringify({ shop_id: 1 });
  const request = new Request("https://example.com/webhooks/compliance", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Hmac-Sha256": "invalid-hmac",
    },
    body,
  });

  const result = await readVerifiedWebhook(request);
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 401);
});

test("returns 401 when the signed body is not a JSON object", async () => {
  const body = "[]";
  const request = new Request("https://example.com/webhooks/compliance", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Hmac-Sha256": sign(body),
    },
    body,
  });

  const result = await readVerifiedWebhook(request);
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 401);
});
