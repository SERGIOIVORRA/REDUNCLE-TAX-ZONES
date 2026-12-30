import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { useEffect } from "react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  PLAN_AMOUNT,
  PLAN_CURRENCY,
  PLAN_INCLUDES,
  PLAN_NAME,
} from "../billing-plan.js";
import {
  cancelMonthlySubscription,
  createMonthlySubscription,
  loadBilling,
  syncBillingAccess,
} from "../billing.server.js";
import styles from "../styles/planes-panel.module.css";

function activateLabel(status) {
  return status === "PENDING" ? "Terminar el pago" : "Activar plan";
}

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);

  try {
    const billing = await loadBilling(admin);
    try {
      const synced = await syncBillingAccess(admin);
      return {
        shop: session.shop,
        billing: synced.billing,
        error: synced.featureError || null,
      };
    } catch (error) {
      return {
        shop: session.shop,
        billing,
        error: error instanceof Error ? error.message : "Shopify no respondió al consultar el plan.",
      };
    }
  } catch (error) {
    return {
      shop: session.shop,
      billing: null,
      error: error instanceof Error ? error.message : "Shopify no respondió al consultar el plan.",
    };
  }
};

export const action = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");

  try {
    const billing = await loadBilling(admin);

    if (intent === "activate") {
      const created = await createMonthlySubscription(admin, session.shop);
      if (!created.confirmationUrl) {
        const synced = await syncBillingAccess(admin);
        return { ok: true, billing: synced.billing, confirmationUrl: null, error: null };
      }
      return { ok: true, billing, confirmationUrl: created.confirmationUrl, error: null };
    }

    if (intent === "cancel") {
      if (formData.get("confirmCancel") !== "on") {
        return { ok: false, billing, confirmationUrl: null, error: "Confirma la cancelación para continuar." };
      }
      await cancelMonthlySubscription(admin);
      const synced = await syncBillingAccess(admin);
      return { ok: true, billing: synced.billing, confirmationUrl: null, error: null };
    }

    return { ok: false, billing, confirmationUrl: null, error: "Acción de plan no reconocida." };
  } catch (error) {
    return {
      ok: false,
      billing: null,
      confirmationUrl: null,
      error: error instanceof Error ? error.message : "Shopify no respondió al gestionar el plan.",
    };
  }
};

export default function Planes() {
  const loaderData = useLoaderData();
  const actionData = useActionData();
  const navigation = useNavigation();
  const billing = actionData?.billing || loaderData.billing;
  const busy = navigation.state !== "idle";
  const error = actionData?.error || loaderData.error;
  const status = billing?.status || "NONE";

  useEffect(() => {
    if (actionData?.confirmationUrl) {
      window.open(actionData.confirmationUrl, "_top");
    }
  }, [actionData?.confirmationUrl]);

  return (
    <s-page heading="Planes">
      <div className={styles.card}>
        <div className={styles.cardBar}></div>
        <div className={styles.cardBody}>
          <p className={styles.kicker}>{PLAN_NAME}</p>
          <h2 className={styles.price}>
            {PLAN_AMOUNT} {PLAN_CURRENCY} / 30 días
          </h2>
          <div className={styles.statusRow}>
            <span className={styles.status}>
              {billing ? billing.label : "sin consultar"}
            </span>
            <span className={styles.status}>Sin prueba gratis</span>
          </div>
          <ul className={styles.includes}>
            {PLAN_INCLUDES.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          {billing?.testCharge ? (
            <p className={styles.note}>Esta tienda de desarrollo usa un cobro de prueba.</p>
          ) : null}
        </div>
      </div>

      <div className={styles.actions}>
        {billing?.paid ? (
          <Form method="post">
            <input type="hidden" name="intent" value="cancel" />
            <s-checkbox
              label="Confirmo que quiero cancelar el plan"
              name="confirmCancel"
            ></s-checkbox>
            <s-button type="submit" tone="critical" loading={busy}>
              Cancelar plan
            </s-button>
          </Form>
        ) : (
          <Form method="post">
            <input type="hidden" name="intent" value="activate" />
            <s-button type="submit" variant="primary" loading={busy} disabled={!billing}>
              {activateLabel(status)}
            </s-button>
            <p className={styles.legal}>
              Al activar aceptas las{" "}
              <s-link href="https://reduncle-tax-zones.onrender.com/condiciones" target="_blank">
                condiciones
              </s-link>{" "}
              y el{" "}
              <s-link href="https://reduncle-tax-zones.onrender.com/tratamiento-datos" target="_blank">
                tratamiento de datos
              </s-link>
              .
            </p>
          </Form>
        )}
      </div>

      {error ? (
        <s-banner tone="critical" heading="No se pudo consultar o cambiar el plan">
          {error} No se activa el precio sin IVA mientras Shopify no confirme el plan.
        </s-banner>
      ) : null}

      {actionData?.ok && !actionData?.confirmationUrl ? (
        <s-banner tone="success" heading="Plan actualizado">
          El estado se ha vuelto a leer en Shopify.
        </s-banner>
      ) : null}

      {!billing?.paid ? (
        <s-banner tone="warning" heading="La app está bloqueada">
          Sin un plan activo no se aplican el descuento ni la validación. Los
          ajustes se conservan. El checkout de la tienda sigue funcionando.
        </s-banner>
      ) : null}

      <s-section heading="Información pública">
        <s-paragraph>
          <s-link href="https://reduncle-tax-zones.onrender.com/privacidad" target="_blank">
            Privacidad
          </s-link>
          {" · "}
          <s-link href="https://reduncle-tax-zones.onrender.com/soporte" target="_blank">
            Soporte
          </s-link>
          {" · "}
          <s-link href="https://reduncle-tax-zones.onrender.com/condiciones" target="_blank">
            Condiciones
          </s-link>
          {" · "}
          <s-link href="https://reduncle-tax-zones.onrender.com/tratamiento-datos" target="_blank">
            Tratamiento de datos
          </s-link>
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
