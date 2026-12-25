import { LEGAL_EMAIL, LEGAL_NAME } from "../legal.js";
import styles from "../styles/public-pages.module.css";

export const meta = () => [{ title: "Condiciones · Reduncle Tax Zones" }];

export default function Condiciones() {
  return (
    <main className={styles.page}>
      <p className={styles.kicker}>Reduncle Tax Zones</p>
      <h1 className={styles.title}>Condiciones</h1>

      <h2>Plan y precio</h2>
      <p>
        El plan se llama Plan mensual, con identificador mensual. Cuesta 50
        USD cada 30 días. No hay prueba gratis. El cobro se hace con la
        Billing API de Shopify.
      </p>

      <h2>Renovación</h2>
      <p>
        Mientras el plan está activo, Shopify lo renueva cada 30 días por el
        mismo importe, salvo que se cancele.
      </p>

      <h2>Cancelación</h2>
      <p>
        El comerciante puede cancelar el plan desde el apartado Planes de la
        aplicación, con confirmación. También puede desinstalar la
        aplicación. Si el plan se cancela, caduca, se rechaza o se congela,
        el descuento y la validación se desactivan. Los ajustes se
        conservan. El checkout de la tienda no se bloquea.
      </p>
      <p>
        Al reinstalar la aplicación hay que aprobar el plan otra vez.
      </p>

      <h2>Alcance fiscal</h2>
      <p>
        La aplicación no calcula IGIC ni IPSI. No es una asesoría fiscal.
        El comerciante es responsable de la configuración de impuestos de
        su tienda y de comprobar que el precio cobrado es el correcto.
      </p>

      <h2>Uso sin plan</h2>
      <p>
        Sin una suscripción activa la aplicación no aplica el precio sin
        IVA. El checkout de Shopify sigue disponible para los compradores.
      </p>

      <h2>Contacto</h2>
      <p>{LEGAL_NAME}</p>
      <p>
        Contacto: <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>
      </p>

      <p>
        Al activar el plan aceptas estas condiciones y el{" "}
        <a href="/tratamiento-datos">tratamiento de datos</a>.
      </p>

      <nav className={styles.nav}>
        <a href="/privacidad">Privacidad</a>
        <a href="/tratamiento-datos">Tratamiento de datos</a>
        <a href="/soporte">Soporte</a>
      </nav>
    </main>
  );
}
