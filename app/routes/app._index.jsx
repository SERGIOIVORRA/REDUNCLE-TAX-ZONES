import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { loadBilling, syncBillingAccess } from "../billing.server.js";
import { DEFAULT_ZONE_HANDLES } from "../tax-zones.js";
import {
  defaultSettings,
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
    const billing = await loadBilling(admin);
    if (!billing.paid) {
      await syncBillingAccess(admin);
      return {
        shop: session.shop,
        settings: defaultSettingsSafe(),
        discountId: null,
        validationId: null,
        missingScopes: false,
        locked: true,
        error: "Activa el plan mensual para usar los ajustes.",
      };
    }

    const ready = (await syncBillingAccess(admin)).ready;
    return {
      shop: session.shop,
      settings: ready.settings,
      discountId: ready.discountId,
      validationId: ready.validationId,
      missingScopes: Boolean(ready.missingScopes),
      locked: false,
      error: null,
    };
  } catch (error) {
    return {
      shop: session.shop,
      settings: defaultSettingsSafe(),
      discountId: null,
      validationId: null,
      missingScopes: false,
      locked: true,
      error: error instanceof Error ? error.message : "No se pudo cargar la configuración.",
    };
  }
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();

  try {
    const billing = await loadBilling(admin);
    if (!billing.paid) {
      await syncBillingAccess(admin);
      return {
        ok: false,
        error: "Sin un plan activo no se pueden guardar los ajustes.",
      };
    }

    const settings = settingsFromForm(formData);
    const saved = await saveSettings(admin, settings, { activate: true });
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
    (zone) => !DEFAULT_ZONE_HANDLES.includes(zone.handle),
  );
  const locked = Boolean(loaderData.locked);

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
          Acepta los permisos de descuentos, validaciones y metaobjects para
          activar el precio sin IVA. El panel sigue disponible mientras tanto.
        </s-banner>
      ) : null}

      {loaderData.error || actionData?.error ? (
        <s-banner tone="critical" heading="No se pudo activar la zona fiscal">
          {actionData?.error || loaderData.error}
        </s-banner>
      ) : null}

      {actionData?.ok ? (
        <s-banner tone="success" heading="Configuración guardada">
          Shopify ha confirmado las zonas, el descuento y la validación.
        </s-banner>
      ) : null}

      {settings && !locked ? (
        <Form method="post">
          <input
            type="hidden"
            name="savedCustomZones"
            value={JSON.stringify(customZones)}
          />

          <s-section heading="Ajustes">
            <s-stack direction="block" gap="base">
              <s-checkbox
                key={`enabled-${settings.enabled}`}
                label="Activar precio sin IVA"
                name="enabled"
                checked={settings.enabled}
              ></s-checkbox>
              <s-checkbox
                key={`prices-${settings.pricesIncludeVat}`}
                label="Los precios de la tienda incluyen IVA"
                name="pricesIncludeVat"
                checked={settings.pricesIncludeVat}
              ></s-checkbox>
              <s-checkbox
                key={`shipping-${settings.adjustShipping}`}
                label="Quitar también el IVA del envío"
                name="adjustShipping"
                checked={settings.adjustShipping}
              ></s-checkbox>
              <s-checkbox
                key={`addresses-${settings.allowDifferentAddresses === true}`}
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
              {settings.zones
                .filter((zone) => DEFAULT_ZONE_HANDLES.includes(zone.handle))
                .map((zone) => (
                  <s-checkbox
                    key={`${zone.handle}-${zone.enabled}`}
                    label={`${zone.name} (${zone.countryCode} ${(zone.postalPrefixes || []).join(", ")})`}
                    name={`zone-${zone.handle}`}
                    checked={zone.enabled}
                  ></s-checkbox>
                ))}
            </s-stack>
          </s-section>

          {customZones.length ? (
            <s-section heading="Zonas propias">
              <s-stack direction="block" gap="base">
                {customZones.map((zone) => (
                  <s-box key={zone.handle} padding="base" border="base" borderRadius="base">
                    <s-stack direction="block" gap="base">
                      <s-checkbox
                        key={`${zone.handle}-${zone.enabled}`}
                        label={`Activar ${zone.name}`}
                        name={`zone-${zone.handle}`}
                        checked={zone.enabled}
                      ></s-checkbox>
                      <s-text-field
                        label="Nombre"
                        name={`name-${zone.handle}`}
                        value={zone.name}
                      ></s-text-field>
                      <s-text-field
                        label="País"
                        name={`country-${zone.handle}`}
                        value={zone.countryCode}
                      ></s-text-field>
                      <s-text-field
                        label="Prefijos de código postal"
                        name={`prefixes-${zone.handle}`}
                        value={(zone.postalPrefixes || []).join(", ")}
                      ></s-text-field>
                      <s-text-field
                        label="Códigos postales exactos"
                        name={`codes-${zone.handle}`}
                        value={(zone.postalCodes || []).join(", ")}
                      ></s-text-field>
                      <s-text-field
                        label="Códigos de provincia"
                        name={`provinces-${zone.handle}`}
                        value={(zone.provinceCodes || []).join(", ")}
                      ></s-text-field>
                      <s-checkbox
                        label={`Borrar ${zone.name}`}
                        name={`delete-${zone.handle}`}
                      ></s-checkbox>
                    </s-stack>
                  </s-box>
                ))}
              </s-stack>
            </s-section>
          ) : null}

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
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
