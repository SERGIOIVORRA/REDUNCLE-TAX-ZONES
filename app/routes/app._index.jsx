import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  ensureTaxZonesReady,
  saveSettings,
  settingsFromForm,
} from "../tax-zones.server.js";

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);

  try {
    const ready = await ensureTaxZonesReady(admin);
    return {
      shop: session.shop,
      settings: ready.settings,
      discountId: ready.discountId,
      error: null,
    };
  } catch (error) {
    return {
      shop: session.shop,
      settings: null,
      discountId: null,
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
    return { ok: true, settings: saved.settings, error: null };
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
      <s-section heading="Precio sin IVA por zona">
        <s-paragraph>
          Cuando el cliente pone la dirección de envío, la app detecta el código
          postal. Si entra en una zona activa, el checkout baja el precio para
          que no pague el IVA.
        </s-paragraph>
        <s-paragraph>
          IGIC e IPSI no los calcula esta app. Si la tienda no usa Shopify Tax,
          Shopify podría seguir mostrando IVA.
        </s-paragraph>
      </s-section>

      {loaderData.error || actionData?.error ? (
        <s-banner tone="critical" heading="No se pudo activar el descuento">
          {actionData?.error || loaderData.error} Si acabas de actualizar la
          app, acepta el permiso de descuentos.
        </s-banner>
      ) : null}

      {actionData?.ok ? (
        <s-banner tone="success" heading="Configuración guardada">
          El ajuste de precio sin IVA queda activo en el checkout.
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
