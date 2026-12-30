import { authenticate, unauthenticated } from "../shopify.server";
import { deleteShopSessions } from "../shop-data.server.js";
import { clearStoredCheckoutIds } from "../tax-zones.server.js";

export const action = async ({ request }) => {
  const { shop, topic } = await authenticate.webhook(request);

  console.log("[webhook] uninstalled", { topic, shop });

  try {
    const { admin } = await unauthenticated.admin(shop);
    await clearStoredCheckoutIds(admin);
  } catch (error) {
    console.warn("[webhook] uninstalled checkout ids not cleared", {
      shop,
      message: error instanceof Error ? error.message : "unknown",
    });
  }

  await deleteShopSessions(shop);

  return new Response();
};
