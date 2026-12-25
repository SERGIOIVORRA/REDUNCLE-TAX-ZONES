import { readVerifiedWebhook } from "../webhook-hmac.server.js";
import { deleteShopSessions } from "../shop-data.server.js";

export const action = async ({ request }) => {
  const verified = await readVerifiedWebhook(request);
  if (!verified.ok) {
    return verified.response;
  }

  const { topic, shop, payload } = verified;

  console.log("[webhook] compliance", {
    topic,
    shop,
    shopId: payload.shop_id ?? null,
  });

  if (topic === "shop/redact") {
    await deleteShopSessions(shop);
  }

  return new Response(null, { status: 200 });
};
