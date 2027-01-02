import { LEGAL_EMAIL, LEGAL_NAME } from "../legal.js";
import styles from "../styles/public-pages.module.css";

export const meta = () => [{ title: "Tratamiento de datos · Reduncle Tax Zones" }];

export default function TratamientoDatos() {
  return (
    <main className={styles.page}>
      <p className={styles.kicker}>Reduncle Tax Zones</p>
      <h1 className={styles.title}>Tratamiento de datos</h1>
      <p>
        Esta página explica qué datos usa la aplicación, para qué, cuánto
        tiempo se conservan, qué medidas se aplican, qué proveedores
        intervienen y cómo se borran. No hace falta iniciar sesión para
        leerla.
      </p>

      <h2>Qué datos</h2>
      <p>
        La aplicación guarda el dominio de la tienda, los tokens de acceso
        cifrados y los ajustes de zonas fiscales. En el checkout, las
        Functions leen solo el país y la provincia de la dirección de envío
        y de la dirección de facturación. No leen código postal, calle,
        ciudad, nombre, teléfono ni coordenadas. Si Precios en el tema está
        activo, el servidor estima país y provincia a partir de la IP del
        visitante, sin guardar esa IP.
      </p>

      <h2>Para qué</h2>
      <p>
        Los datos de la tienda sirven para autenticar la aplicación y
        guardar la configuración. El país y la provincia sirven solo para
        decidir si el checkout aplica el descuento Precio sin IVA y si la
        validación debe pedir la misma dirección en facturación y envío.
        La IP, cuando se usa, sirve solo para mostrar precios sin IVA en la
        tienda antes del checkout.
      </p>

      <h2>Conservación</h2>
      <p>
        Los tokens y la sesión se conservan mientras la aplicación está
        instalada. Los ajustes de zonas viven en metafields y metaobjects
        de la tienda Shopify. El país y la provincia del checkout no se
        guardan en la base de datos de la aplicación, no se escriben en
        metafields y no se incluyen en los registros.
      </p>

      <h2>Medidas</h2>
      <p>
        Los tokens se cifran con AES-256-GCM. La base de datos de Render
        solo conserva las sesiones necesarias para autenticar la app. Los
        registros de webhooks anotan el tema, la tienda y, en privacidad,
        el identificador de tienda.
      </p>

      <h2>Proveedores</h2>
      <p>
        Shopify procesa el checkout, los metafields, los metaobjects, el
        descuento, la validación y el cobro del plan. Render aloja la
        aplicación y el disco persistente donde está la base de datos de
        sesiones.
      </p>

      <h2>Borrado</h2>
      <p>
        Al desinstalar la aplicación, el webhook de desinstalación borra
        las sesiones de esa tienda. El webhook de redacción de tienda
        también borra esas sesiones. Puedes pedir acceso, rectificación o
        borrado escribiendo a{" "}
        <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>.
      </p>

      <h2>Responsable</h2>
      <p>{LEGAL_NAME}</p>
      <p>
        Contacto: <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>
      </p>

      <nav className={styles.nav}>
        <a href="/privacidad">Privacidad</a>
        <a href="/condiciones">Condiciones</a>
        <a href="/soporte">Soporte</a>
      </nav>
    </main>
  );
}
