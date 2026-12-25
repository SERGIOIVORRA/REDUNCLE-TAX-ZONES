import { authenticate, unauthenticated } from "../shopify.server";
import { syncBillingAccess } from "../billing.server.js";

export const action = async ({ request }) => {
  const { shop, topic } = await authenticate.webhook(request);

  console.log("[webhook] subscription-update", { topic, shop });

  try {
    const { admin } = await unauthenticated.admin(shop);
    const synced = await syncBillingAccess(admin);
    console.log("[webhook] subscription-synced", {
      shop,
      status: synced.billing.status,
      activated: synced.activated,
    });
  } catch (error) {
    console.error("[webhook] subscription-update failed", {
      shop,
      message: error instanceof Error ? error.message : "unknown",
    });
    return new Response("Subscription sync failed.", { status: 500 });
  }

  return new Response();
};
