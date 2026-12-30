import {
  deactivateTaxZoneFeatures,
  ensureTaxZonesReady,
  loadSettings,
} from "./tax-zones.server.js";
import {
  APP_HANDLE,
  PLAN_AMOUNT,
  PLAN_CURRENCY,
  PLAN_HANDLE,
  PLAN_INTERVAL,
  PLAN_NAME,
} from "./billing-plan.js";

export {
  APP_HANDLE,
  PLAN_AMOUNT,
  PLAN_CURRENCY,
  PLAN_HANDLE,
  PLAN_INTERVAL,
  PLAN_NAME,
};

const STATUS_LABELS = {
  ACTIVE: "activo",
  PENDING: "pendiente",
  CANCELLED: "cancelado",
  DECLINED: "cancelado",
  EXPIRED: "cancelado",
  FROZEN: "congelado",
  NONE: "sin plan",
};

async function graphql(admin, query, variables) {
  const response = await admin.graphql(query, { variables });
  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((error) => error.message).join("; "));
  }
  return json.data;
}

function throwUserErrors(userErrors, action) {
  if (userErrors?.length) {
    throw new Error(`${action}: ${userErrors.map((error) => error.message).join("; ")}`);
  }
}

export function statusLabel(status) {
  return STATUS_LABELS[status] || "sin plan";
}

export function isPaidStatus(status) {
  return status === "ACTIVE";
}

function pickPlanSubscription(subscriptions) {
  const named = (subscriptions || []).filter((item) => item?.name === PLAN_NAME);
  const active = named.find((item) => item.status === "ACTIVE");
  if (active) return active;
  return [...named].sort((left, right) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")))[0] || null;
}

function shopHandle(shop) {
  return String(shop || "")
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\.myshopify\.com$/i, "")
    .replace(/\/.*$/, "");
}

export async function loadBilling(admin) {
  const data = await graphql(
    admin,
    `#graphql
      query BillingState {
        shop {
          id
          plan {
            partnerDevelopment
            publicDisplayName
          }
        }
        currentAppInstallation {
          id
          activeSubscriptions {
            id
            name
            status
            test
            createdAt
          }
          allSubscriptions(first: 20) {
            nodes {
              id
              name
              status
              test
              createdAt
            }
          }
        }
      }
    `,
  );

  if (!data?.shop || !data?.currentAppInstallation) {
    throw new Error("Shopify no devolvió el estado de la suscripción.");
  }

  const subscriptions = [
    ...(data.currentAppInstallation.activeSubscriptions || []),
    ...(data.currentAppInstallation.allSubscriptions?.nodes || []),
  ];
  const active = subscriptions.find(
    (item) => item.name === PLAN_NAME && item.status === "ACTIVE",
  );
  const subscription = active || pickPlanSubscription(subscriptions);
  const status = active ? "ACTIVE" : subscription?.status || "NONE";

  return {
    shopId: data.shop.id,
    partnerDevelopment: data.shop.plan?.partnerDevelopment === true,
    planName: data.shop.plan?.publicDisplayName || "",
    status,
    label: statusLabel(status),
    paid: isPaidStatus(status),
    subscription,
    testCharge: data.shop.plan?.partnerDevelopment === true,
  };
}

export function billingReturnUrl(shop) {
  const handle = shopHandle(shop);
  if (!handle) {
    throw new Error("Falta la tienda para volver del cobro.");
  }
  const appKey = String(process.env.SHOPIFY_API_KEY || APP_HANDLE).trim() || APP_HANDLE;
  return `https://admin.shopify.com/store/${handle}/apps/${appKey}/app/planes`;
}

export async function createMonthlySubscription(admin, shop) {
  const billing = await loadBilling(admin);
  if (billing.paid) {
    return { billing, confirmationUrl: null };
  }

  const data = await graphql(
    admin,
    `#graphql
      mutation CreateMonthlyPlan($name: String!, $returnUrl: URL!, $test: Boolean, $lineItems: [AppSubscriptionLineItemInput!]!) {
        appSubscriptionCreate(name: $name, returnUrl: $returnUrl, test: $test, lineItems: $lineItems) {
          confirmationUrl
          appSubscription { id name status }
          userErrors { field message }
        }
      }
    `,
    {
      name: PLAN_NAME,
      returnUrl: billingReturnUrl(shop),
      test: billing.testCharge,
      lineItems: [
        {
          plan: {
            appRecurringPricingDetails: {
              price: { amount: PLAN_AMOUNT, currencyCode: PLAN_CURRENCY },
              interval: PLAN_INTERVAL,
            },
          },
        },
      ],
    },
  );

  throwUserErrors(data.appSubscriptionCreate?.userErrors, "No se pudo crear el plan");
  const confirmationUrl = data.appSubscriptionCreate?.confirmationUrl;
  if (!confirmationUrl) {
    throw new Error("Shopify no devolvió la página de aprobación del plan.");
  }

  return {
    billing,
    confirmationUrl,
    subscription: data.appSubscriptionCreate.appSubscription,
  };
}

export async function cancelMonthlySubscription(admin) {
  const billing = await loadBilling(admin);
  if (!billing.subscription?.id || billing.status !== "ACTIVE") {
    throw new Error("No hay un plan activo que cancelar.");
  }

  const data = await graphql(
    admin,
    `#graphql
      mutation CancelMonthlyPlan($id: ID!) {
        appSubscriptionCancel(id: $id, prorate: false) {
          appSubscription { id status }
          userErrors { field message }
        }
      }
    `,
    { id: billing.subscription.id },
  );
  throwUserErrors(data.appSubscriptionCancel?.userErrors, "No se pudo cancelar el plan");
  return loadBilling(admin);
}

export async function syncBillingAccess(admin) {
  const billing = await loadBilling(admin);
  if (billing.paid) {
    const ready = await ensureTaxZonesReady(admin);
    return { billing, ready, activated: true };
  }

  try {
    const ready = await deactivateTaxZoneFeatures(admin);
    return { billing, ready, activated: false };
  } catch (error) {
    console.error("[billing] unpaid checkout deactivation failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    let ready = { settings: null, discountId: null, validationId: null, missingScopes: false };
    try {
      ready = await loadSettings(admin);
    } catch {
      ready = { settings: null, discountId: null, validationId: null, missingScopes: false };
    }
    return {
      billing,
      ready,
      activated: false,
      featureError: error instanceof Error ? error.message : "No se pudo desactivar el checkout.",
    };
  }
}
