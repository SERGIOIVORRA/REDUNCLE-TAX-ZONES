import { authenticate, unauthenticated } from "../shopify.server";
import db from "../db.server";
import { syncBillingAccess } from "../billing.server.js";

export const action = async ({ request }) => {
  const { payload, session, topic, shop } = await authenticate.webhook(request);

  console.log("[webhook] scopes-update", { topic, shop });
  const current = payload.current;

  if (session) {
    await db.session.update({
      where: {
        id: session.id,
      },
      data: {
        scope: current.toString(),
      },
    });
  }

  try {
    const { admin } = await unauthenticated.admin(shop);
    await syncBillingAccess(admin);
  } catch (error) {
    console.error("[webhook] scopes-update activation failed", {
      shop,
      message: error instanceof Error ? error.message : "unknown",
    });
  }

  return new Response();
};
