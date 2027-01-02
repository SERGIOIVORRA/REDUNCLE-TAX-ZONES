import { LEGAL_EMAIL, LEGAL_NAME } from "../legal.js";
import styles from "../styles/public-pages.module.css";

export const meta = () => [{ title: "Privacidad · Reduncle Tax Zones" }];

export default function Privacidad() {
  return (
    <main className={styles.page}>
      <p className={styles.kicker}>Reduncle Tax Zones</p>
      <h1 className={styles.title}>Privacidad</h1>
      <p>
        Esta página describe qué datos usa la aplicación Reduncle Tax Zones y
        para qué. No hace falta iniciar sesión para leerla.
      </p>

      <h2>Datos que guarda la aplicación</h2>
      <p>
        La aplicación guarda el dominio de la tienda, los tokens de acceso
        cifrados y los ajustes de zonas fiscales. Los tokens se cifran con
        AES-256-GCM. Los ajustes de territorios, el identificador del descuento
        y el identificador de la validación se guardan en metafields y
        metaobjects de la propia tienda Shopify.
      </p>
      <p>
        La base de datos de la aplicación, alojada en Render, solo conserva las
        sesiones de la tienda necesarias para autenticar la app.
      </p>

      <h2>Datos que leen las Functions y que no se guardan</h2>
      <p>
        Para calcular el precio sin IVA, las Functions de descuento y de
        validación leen solo el país y la provincia de la dirección de
        envío y de la dirección de facturación del checkout.
      </p>
      <p>
        Si el comerciante activa Precios en el tema, la tienda consulta
        nuestro servidor para estimar el país y la provincia del visitante a
        partir de su dirección IP. No se pide permiso de ubicación al
        navegador. La IP se usa solo para esa consulta, no se guarda en la
        base de datos y no se escribe en los registros.
      </p>
      <p>
        Esos datos de dirección se usan solo durante el cálculo del checkout.
        La aplicación no los guarda en su base de datos, no los escribe en
        metafields y no los incluye en los registros. Los registros de
        webhooks anotan el tema, la tienda y, en privacidad, el identificador
        de tienda. No anotan provincias ni direcciones.
      </p>

      <h2>Conservación y borrado</h2>
      <p>
        Los tokens y la sesión se conservan mientras la app está instalada.
        Al desinstalar la app, el webhook de desinstalación borra las sesiones
        de esa tienda. El webhook de redacción de tienda también borra esas
        sesiones. Los ajustes que viven en Shopify siguen las reglas de
        conservación de Shopify para la tienda.
      </p>
      <p>
        Al reinstalar, la tienda tiene que aprobar de nuevo el plan de pago.
        La aplicación no reutiliza una suscripción anterior.
      </p>

      <h2>Proveedores</h2>
      <p>
        Shopify procesa el checkout, los metafields, los metaobjects, el
        descuento, la validación y el cobro del plan. Render aloja la
        aplicación y el disco persistente donde está la base de datos de
        sesiones.
      </p>

      <h2>Derechos</h2>
      <p>
        Puedes pedir acceso, rectificación o borrado de los datos de la
        tienda escribiendo a{" "}
        <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>. Shopify
        también envía las solicitudes de privacidad de clientes a los
        webhooks de cumplimiento de la aplicación.
      </p>

      <h2>Responsable</h2>
      <p>{LEGAL_NAME}</p>
      <p>
        Contacto: <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>
      </p>

      <p>
        El detalle del tratamiento está en{" "}
        <a href="/tratamiento-datos">Tratamiento de datos</a>.
      </p>

      <nav className={styles.nav}>
        <a href="/tratamiento-datos">Tratamiento de datos</a>
        <a href="/soporte">Soporte</a>
        <a href="/condiciones">Condiciones</a>
      </nav>
    </main>
  );
}
