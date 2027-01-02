import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { syncBillingAccess } from "../billing.server.js";
import {
  defaultThemePriceSettings,
  themePriceSettingsFromForm,
  zoneDiscrepancies,
} from "../theme-prices-core.js";
import {
  loadThemePriceState,
  saveThemePriceSettings,
  saveThemeSupportRequest,
} from "../theme-prices.server.js";
import styles from "../styles/theme-prices-panel.module.css";

function shopHandle(shop) {
  return String(shop || "")
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\.myshopify\.com$/i, "")
    .replace(/\/.*$/, "");
}

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);

  try {
    const synced = await syncBillingAccess(admin);
    const state = await loadThemePriceState(admin);
    const apiKey = process.env.SHOPIFY_API_KEY || "";
    const handle = shopHandle(session.shop);
    return {
      shop: session.shop,
      locked: !synced.billing.paid,
      checkoutSettings: state.checkoutSettings,
      themeSettings: state.themeSettings,
      shopName: state.shopName,
      shopEmail: state.shopEmail,
      themeEditorUrl: `https://admin.shopify.com/store/${handle}/themes/current/editor?context=apps&activateAppId=${apiKey}/theme-prices`,
      error: synced.featureError || null,
    };
  } catch (error) {
    return {
      shop: session.shop,
      locked: true,
      checkoutSettings: { zones: [] },
      themeSettings: defaultThemePriceSettings(),
      shopName: "",
      shopEmail: "",
      themeEditorUrl: "",
      error: error instanceof Error ? error.message : "No se pudo cargar Precios en el tema.",
    };
  }
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "save");

  try {
    const billing = (await syncBillingAccess(admin)).billing;
    if (!billing.paid) {
      return {
        ok: false,
        error: "Sin un plan activo no se pueden guardar los ajustes.",
      };
    }

    const state = await loadThemePriceState(admin);

    if (intent === "support") {
      await saveThemeSupportRequest(admin, {
        shopName: formData.get("shopName"),
        email: formData.get("email"),
        themeName: formData.get("themeName"),
        exampleUrl: formData.get("exampleUrl"),
        description: formData.get("description"),
      });
      return { ok: true, support: true, error: null };
    }

    const handles = (state.checkoutSettings.zones || []).map((zone) => zone.handle);
    const themeSettings = themePriceSettingsFromForm(formData, handles);
    const saved = await saveThemePriceSettings(admin, themeSettings);
    return {
      ok: true,
      themeSettings: saved.themeSettings,
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "No se pudo guardar la configuración.",
    };
  }
};

export default function PreciosTema() {
  const loaderData = useLoaderData();
  const actionData = useActionData();
  const navigation = useNavigation();
  const saving = navigation.state !== "idle";
  const themeSettings = actionData?.themeSettings || loaderData.themeSettings;
  const zones = loaderData.checkoutSettings?.zones || [];
  const discrepancy = zoneDiscrepancies(zones, themeSettings);

  return (
    <s-page heading="Precios en el tema">
      <div className={styles.hero}>
        <div className={styles.heroBar}></div>
        <div className={styles.heroBody}>
          <p className={styles.kicker}>Tienda online</p>
          <h2 className={styles.title}>Precios en el tema</h2>
          <p className={styles.lead}>
            Muestra automáticamente los precios sin IVA a los visitantes de los
            territorios seleccionados, permitiéndoles visualizar los precios
            correspondientes a su ubicación antes de llegar al checkout.
          </p>
        </div>
      </div>

      <s-banner tone="warning" heading="Activa la integración en tu tema">
        Para que los precios se actualicen automáticamente según la ubicación
        de tus clientes, debes activar nuestra aplicación en el editor de temas
        de Shopify. Activar esta funcionalidad desde nuestra aplicación no es
        suficiente.
      </s-banner>

      <s-section heading="Instrucciones de activación">
        <ol className={styles.steps}>
          <li>Accede al editor de temas de Shopify.</li>
          <li>Abre la sección de aplicaciones insertadas (App embeds).</li>
          <li>Activa el interruptor correspondiente a nuestra aplicación.</li>
          <li>Guarda los cambios del tema.</li>
        </ol>
        {loaderData.themeEditorUrl ? (
          <s-button href={loaderData.themeEditorUrl} target="_blank" variant="primary">
            Activar en mi tema
          </s-button>
        ) : null}
        <img
          className={styles.screenshot}
          src="/precios-tema-embed.png"
          alt="Interruptor Precios en el tema activado en Incrustaciones de apps"
        />
      </s-section>

      {loaderData.error || actionData?.error ? (
        <s-banner tone="critical" heading="No se pudo actualizar Precios en el tema">
          {actionData?.error || loaderData.error}
        </s-banner>
      ) : null}

      {actionData?.ok && !actionData?.support ? (
        <s-banner tone="success" heading="Configuración guardada">
          Shopify ha confirmado los ajustes de precios en el tema.
        </s-banner>
      ) : null}

      {actionData?.ok && actionData?.support ? (
        <s-banner tone="success" heading="Solicitud enviada">
          Hemos recibido la petición de asistencia para tu tema.
        </s-banner>
      ) : null}

      {discrepancy.hasDiscrepancy ? (
        <s-banner tone="info" heading="Territorios distintos al checkout">
          Los territorios de Precios en el tema no coinciden con los del
          checkout. Los precios de la tienda y el importe final pueden no ser
          iguales.
        </s-banner>
      ) : null}

      <Form method="post">
        <input type="hidden" name="intent" value="save" />
        <s-section heading="Configuración">
          <s-stack direction="block" gap="base">
            <s-switch
              key={`theme-enabled-${themeSettings.enabled}`}
              label="Activar precios sin IVA en el tema"
              name="themeEnabled"
              checked={themeSettings.enabled === true}
            ></s-switch>
            {zones.map((zone) => (
              <s-checkbox
                key={`${zone.handle}-${(themeSettings.zoneHandles || []).includes(zone.handle)}`}
                label={`${zone.name} (${zone.countryCode} ${(zone.provinceCodes || []).join(", ")})`}
                name={`theme-zone-${zone.handle}`}
                checked={(themeSettings.zoneHandles || []).includes(zone.handle)}
              ></s-checkbox>
            ))}
          </s-stack>
        </s-section>
        <s-button type="submit" variant="primary" loading={saving}>
          Guardar
        </s-button>
      </Form>

      <s-banner tone="info" heading="Precisión de la ubicación">
        La ubicación de los visitantes se determina automáticamente mediante su
        dirección IP. En algunos casos, especialmente cuando se utilizan VPN o
        determinadas redes móviles, la ubicación detectada puede no coincidir
        con la ubicación real del comprador. El tratamiento fiscal definitivo
        se determinará en el checkout según la dirección del pedido.
      </s-banner>

      <s-section heading="¿Los precios no se actualizan correctamente en tu tema?">
        <s-paragraph>
          Si utilizas un tema personalizado o has realizado modificaciones en el
          código de tu tienda, es posible que necesitemos adaptar la
          integración. Ponte en contacto con nuestro equipo y te ayudaremos a
          configurar esta funcionalidad correctamente.
        </s-paragraph>
        <Form method="post">
          <input type="hidden" name="intent" value="support" />
          <s-stack direction="block" gap="base">
            <s-text-field
              label="Nombre de la tienda"
              name="shopName"
              value={loaderData.shopName}
            ></s-text-field>
            <s-email-field
              label="Correo electrónico de contacto"
              name="email"
              value={loaderData.shopEmail}
            ></s-email-field>
            <s-text-field label="Nombre del tema" name="themeName"></s-text-field>
            <s-url-field
              label="URL de ejemplo donde no se actualizan correctamente los precios"
              name="exampleUrl"
            ></s-url-field>
            <s-text-area
              label="Descripción del problema"
              name="description"
              rows={4}
            ></s-text-area>
            <s-button type="submit" variant="primary" loading={saving}>
              Solicitar asistencia
            </s-button>
          </s-stack>
        </Form>
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
