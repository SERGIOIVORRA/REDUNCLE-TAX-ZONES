import { authenticate } from "../shopify.server";
import { deleteShopSessions } from "../shop-data.server.js";

export const action = async ({ request }) => {
  const { shop, topic } = await authenticate.webhook(request);

  console.log("[webhook] uninstalled", { topic, shop });

  await deleteShopSessions(shop);

  return new Response();
};
