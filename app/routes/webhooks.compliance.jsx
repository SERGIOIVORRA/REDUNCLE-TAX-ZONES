import crypto from "node:crypto";

function isValidWebhookBody(rawBody) {
  if (!rawBody.startsWith("{")) {
    return false;
  }

  try {
    const parsed = JSON.parse(rawBody);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

function verifyShopifyHmac(rawBody, hmacHeader, secret) {
  if (!secret || typeof hmacHeader !== "string" || !hmacHeader) {
    return false;
  }

  const digest = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("base64");

  const expected = Buffer.from(digest, "utf8");
  const actual = Buffer.from(hmacHeader, "utf8");

  if (expected.length !== actual.length) {
    return false;
  }

  return crypto.timingSafeEqual(expected, actual);
}

export const action = async ({ request }) => {
  const secret = process.env.SHOPIFY_API_SECRET || "";

  if (!secret) {
    return new Response("Webhook secret is not configured.", { status: 500 });
  }

  const rawBody = await request.text();
  const hmacHeader = request.headers.get("x-shopify-hmac-sha256");

  if (!verifyShopifyHmac(rawBody, hmacHeader, secret) || !isValidWebhookBody(rawBody)) {
    return new Response("HMAC validation failed.", { status: 401 });
  }

  const topic = request.headers.get("x-shopify-topic") || "unknown";
  const shop = request.headers.get("x-shopify-shop-domain") || "unknown";
  const payload = JSON.parse(rawBody);

  console.log("[webhook] compliance", {
    topic,
    shop,
    shopId: payload.shop_id ?? null,
  });

  return new Response(null, { status: 200 });
};
