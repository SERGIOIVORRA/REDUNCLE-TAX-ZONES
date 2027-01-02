import { redirect, Form, useActionData, useLoaderData } from "react-router";
import { login } from "../../shopify.server";
import { appHomePath, shouldOpenEmbeddedAppHome } from "../../app-home.js";
import { loginErrorMessage } from "./error.server";
import styles from "./styles.module.css";

export const loader = async ({ request }) => {
  const url = new URL(request.url);

  if (shouldOpenEmbeddedAppHome(request)) {
    throw redirect(appHomePath(url.searchParams.toString()));
  }

  return { showForm: Boolean(login) };
};

export const action = async ({ request }) => {
  const errors = loginErrorMessage(await login(request));

  return { errors };
};

export default function App() {
  const { showForm } = useLoaderData();
  const actionData = useActionData();
  const errors = actionData?.errors;

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>Reduncle Tax Zones</h1>
        <p className={styles.text}>
          Gestión de exenciones de IVA por territorio para tiendas Shopify.
        </p>
        {showForm && (
          <Form className={styles.form} method="post">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>{errors?.shop ?? "e.g: my-shop-domain.myshopify.com"}</span>
            </label>
            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
        <ul className={styles.list}>
          <li>
            <strong>Territorios</strong>. El comerciante elige dónde no debe
            cobrarse el IVA español.
          </li>
          <li>
            <strong>Plan mensual</strong>. 50 USD cada 30 días, cobrado por
            Shopify. Sin plan activo la app no aplica el descuento.
          </li>
          <li>
            <strong>Panel en español</strong>. Toda la configuración se hace
            desde la aplicación, sin tocar código.
          </li>
        </ul>
        <p className={styles.text}>
          <a href="/privacidad">Privacidad</a>
          {" · "}
          <a href="/soporte">Soporte</a>
          {" · "}
          <a href="/condiciones">Condiciones</a>
        </p>
      </div>
    </div>
  );
}
