import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import { importAppModule } from "./helpers.mjs";

process.env.NODE_ENV = "test";
process.env.SHOPIFY_API_SECRET = "test-api-secret";

const { readVerifiedWebhook } = await importAppModule("./app/webhook-hmac.server.js");

function sign(body, secret = "test-api-secret") {
  return crypto.createHmac("sha256", secret).update(body, "utf8").digest("base64");
}

test("privacy webhook route verifies HMAC before handling the body", () => {
  const source = fs.readFileSync(
    new URL("../app/routes/webhooks.compliance.jsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /readVerifiedWebhook/);
  assert.match(source, /verified\.response/);
});

test("privacy webhook accepts a valid HMAC", async () => {
  const body = JSON.stringify({ shop_id: 1, shop_domain: "demo.myshopify.com" });
  const request = new Request("https://example.com/webhooks/compliance", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Hmac-Sha256": sign(body),
      "X-Shopify-Topic": "customers/data_request",
      "X-Shopify-Shop-Domain": "demo.myshopify.com",
    },
    body,
  });

  const result = await readVerifiedWebhook(request);
  assert.equal(result.ok, true);
});

test("privacy webhook returns 401 for an invalid HMAC", async () => {
  const body = JSON.stringify({ shop_id: 1, shop_domain: "demo.myshopify.com" });
  const request = new Request("https://example.com/webhooks/compliance", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Hmac-Sha256": "invalid-hmac",
      "X-Shopify-Topic": "shop/redact",
      "X-Shopify-Shop-Domain": "demo.myshopify.com",
    },
    body,
  });

  const result = await readVerifiedWebhook(request);
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 401);
});
