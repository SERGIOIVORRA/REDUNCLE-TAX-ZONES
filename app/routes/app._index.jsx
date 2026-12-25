import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  defaultSettings,
  ensureTaxZonesReady,
  saveSettings,
  settingsFromForm,
} from "../tax-zones.server.js";
import styles from "../styles/tax-zones-panel.module.css";

function defaultSettingsSafe() {
  return defaultSettings();
}

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);

  try {
    const ready = await ensureTaxZonesReady(admin);
    return {
      shop: session.shop,
      settings: ready.settings,
      discountId: ready.discountId,
      validationId: ready.validationId,
      missingScopes: Boolean(ready.missingScopes),
      error: null,
    };
  } catch (error) {
    return {
      shop: session.shop,
      settings: defaultSettingsSafe(),
      discountId: null,
      validationId: null,
      missingScopes: true,
      error: error instanceof Error ? error.message : "No se pudo cargar la configuración.",
    };
  }
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();

  try {
    const settings = settingsFromForm(formData);
    const saved = await saveSettings(admin, settings);
    return {
      ok: true,
      settings: saved.settings,
      missingScopes: Boolean(saved.missingScopes),
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "No se pudo guardar la configuración.",
    };
  }
};

export default function Index() {
  const loaderData = useLoaderData();
  const actionData = useActionData();
  const navigation = useNavigation();
  const settings = actionData?.settings || loaderData.settings;
  const saving = navigation.state !== "idle";
  const customZones = (settings?.zones || []).filter(
    (zone) => !["canarias", "ceuta", "melilla"].includes(zone.handle),
  );

  return (
    <s-page heading="Reduncle Tax Zones">
      <div className={styles.hero}>
        <div className={styles.heroBar}></div>
        <div className={styles.heroBody}>
          <p className={styles.kicker}>Checkout por territorio</p>
          <h2 className={styles.title}>El cliente paga sin IVA en las zonas activas</h2>
          <p className={styles.lead}>
            Cuando hay dirección, el checkout baja el precio con el descuento
            Precio sin IVA. Si aún no hay envío, se usa la facturación.
          </p>
          <div className={styles.pills}>
            <span className={styles.pill}>Canarias</span>
            <span className={styles.pill}>Ceuta</span>
            <span className={styles.pill}>Melilla</span>
          </div>
        </div>
      </div>

      <s-section heading="Cómo se aplica">
        <s-paragraph>
          La zona se detecta por código postal y, si falta, por provincia.
          IGIC e IPSI no los calcula esta app.
        </s-paragraph>
        <s-paragraph>
          Si los precios no incluyen IVA, no se aplica descuento: Shopify ya
          deja esas zonas sin el impuesto.
        </s-paragraph>
      </s-section>

      {loaderData.missingScopes || actionData?.missingScopes ? (
        <s-banner tone="warning" heading="Faltan permisos">
          Acepta los permisos de descuentos y de validaciones para activar el
          precio sin IVA. El panel sigue disponible mientras tanto.
        </s-banner>
      ) : null}

      {loaderData.error || actionData?.error ? (
        <s-banner tone="critical" heading="No se pudo activar la zona fiscal">
          {actionData?.error || loaderData.error}
        </s-banner>
      ) : null}

      {actionData?.ok ? (
        <s-banner tone="success" heading="Configuración guardada">
          El precio sin IVA y el control de direcciones quedan activos en el checkout.
        </s-banner>
      ) : null}

      {settings ? (
        <Form method="post">
          <input
            type="hidden"
            name="savedCustomZones"
            value={JSON.stringify(customZones)}
          />

          <s-section heading="Ajustes">
            <s-stack direction="block" gap="base">
              <s-checkbox
                label="Activar precio sin IVA"
                name="enabled"
                checked={settings.enabled}
              ></s-checkbox>
              <s-checkbox
                label="Los precios de la tienda incluyen IVA"
                name="pricesIncludeVat"
                checked={settings.pricesIncludeVat}
              ></s-checkbox>
              <s-checkbox
                label="Quitar también el IVA del envío"
                name="adjustShipping"
                checked={settings.adjustShipping}
              ></s-checkbox>
              <s-checkbox
                label="Permitir facturación y envío distintos, sin aplicar el descuento"
                name="allowDifferentAddresses"
                checked={settings.allowDifferentAddresses === true}
              ></s-checkbox>
              <s-number-field
                label="Tipo de IVA por defecto"
                name="defaultVatRate"
                value={String(settings.defaultVatRate)}
                min={0}
                max={30}
                step={0.1}
              ></s-number-field>
            </s-stack>
          </s-section>

          <s-section heading="Zonas">
            <s-stack direction="block" gap="base">
              {settings.zones.map((zone) => (
                <s-checkbox
                  key={zone.handle}
                  label={`${zone.name} (${zone.countryCode} ${(zone.postalPrefixes || []).join(", ")})`}
                  name={`zone-${zone.handle}`}
                  checked={zone.enabled}
                ></s-checkbox>
              ))}
            </s-stack>
          </s-section>

          <s-section heading="Añadir zona propia">
            <s-stack direction="block" gap="base">
              <s-text-field label="Nombre" name="customName"></s-text-field>
              <s-text-field
                label="País"
                name="customCountry"
                value="ES"
              ></s-text-field>
              <s-text-field
                label="Prefijos de código postal"
                name="customPrefixes"
                placeholder="35, 38"
              ></s-text-field>
              <s-text-field
                label="Códigos postales exactos"
                name="customCodes"
                placeholder="35001"
              ></s-text-field>
              <s-text-field
                label="Códigos de provincia"
                name="customProvinces"
                placeholder="GC, TF"
              ></s-text-field>
            </s-stack>
          </s-section>

          <s-button type="submit" variant="primary" loading={saving}>
            Guardar
          </s-button>
        </Form>
      ) : null}
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
