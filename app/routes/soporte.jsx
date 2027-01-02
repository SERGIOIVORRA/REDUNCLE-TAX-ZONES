import { LEGAL_EMAIL, LEGAL_NAME } from "../legal.js";
import styles from "../styles/public-pages.module.css";

export const meta = () => [{ title: "Soporte · Reduncle Tax Zones" }];

export default function Soporte() {
  return (
    <main className={styles.page}>
      <p className={styles.kicker}>Reduncle Tax Zones</p>
      <h1 className={styles.title}>Soporte</h1>
      <p>{LEGAL_NAME}</p>
      <p>
        Contacto: <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>
      </p>

      <h2>Preguntas frecuentes</h2>
      <h2>¿Qué hace la aplicación?</h2>
      <p>
        En el checkout, si los precios incluyen IVA, aplica el descuento
        Precio sin IVA cuando la dirección corresponde a una zona activa,
        como Canarias, Ceuta, Melilla o una zona propia. Si el comerciante
        activa Precios en el tema, la tienda puede mostrar esos precios
        antes del checkout según la ubicación estimada por IP.
      </p>

      <h2>¿Calcula IGIC o IPSI?</h2>
      <p>
        No. La aplicación no calcula IGIC ni IPSI y no es una asesoría
        fiscal.
      </p>

      <h2>¿Qué pasa si no hay plan activo?</h2>
      <p>
        Los ajustes quedan bloqueados. El descuento y la validación se
        desactivan en Shopify. Los ajustes se conservan. El checkout de la
        tienda sigue funcionando con normalidad.
      </p>

      <h2>¿Cómo se cancela el plan?</h2>
      <p>
        En la aplicación, apartado Planes, usa Cancelar plan y confirma la
        cancelación. El cobro lo gestiona Shopify.
      </p>

      <h2>¿Dónde se configuran las zonas?</h2>
      <p>
        En el panel de la aplicación, con el plan activo. Las zonas propias
        se pueden editar y borrar. Canarias, Ceuta y Melilla se pueden
        encender o apagar.
      </p>

      <h2>¿La aplicación guarda las direcciones del checkout?</h2>
      <p>
        No. Las Functions leen solo país y provincia para calcular el
        precio. Esos datos no se guardan ni se escriben en los registros.
      </p>

      <nav className={styles.nav}>
        <a href="/privacidad">Privacidad</a>
        <a href="/condiciones">Condiciones</a>
      </nav>
    </main>
  );
}
