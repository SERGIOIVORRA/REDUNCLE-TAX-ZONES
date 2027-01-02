# Precios en el tema

Funcionalidad adicional e independiente del descuento de checkout.

## Qué hace

Muestra precios sin IVA en la tienda online según la ubicación estimada por IP. No cambia precios reales, carrito ni checkout.

Está desactivada por defecto.

## Activación

1. Plan activo.
2. En la app: **Precios en el tema** → activar, marcar territorios y guardar.
3. En el editor de temas: App embeds → activar **Precios en el tema** → guardar.

El botón **Activar en mi tema** abre el editor. La captura de esa pantalla está en la página de la app.

## Geolocalización

- La IP se lee en el servidor a través del App Proxy `/apps/reduncle-tax-zones`.
- Se usa `geoip-lite` en el backend. No hay claves en el JavaScript de la tienda.
- No se pide GPS ni código postal.
- Si la detección falla, se mantienen los precios originales.
- La IP no se guarda en SQLite ni en metafields. Solo hay una caché en memoria de corta duración.

Canarias, Ceuta y Melilla se reconocen por región/provincia. Madrid no aplica precio sin IVA.

## Compatibilidad

Pensado para Dawn y temas con selectores de precio similares (`.price-item`, `.price .money`, `[data-price]`, carrito). Si un tema no expone esos nodos, se dejan los precios originales.

El formulario de asistencia guarda la solicitud en un metafield de la tienda.

## Privacidad y revisión Shopify

Hay que actualizar:

- Política de privacidad y tratamiento de datos, porque ahora se usa la IP del visitante.
- Ficha de la app, si se publica esta función.

Añadir un Theme App Extension y App Proxy suele requerir una nueva revisión de Shopify.

Shopify exige `write_app_proxy` para el App Proxy. El estado del App Embed no se muestra porque comprobar el tema publicado exigiría `read_themes`.

## Despliegue

Cuando toque publicar:

1. `shopify app deploy` para la extensión, metafields y App Proxy.
2. Desplegar el backend en Render para `/proxy/theme-prices`.
3. Actualizar `SCOPES` en Render con `write_app_proxy` y pedir a la tienda que apruebe el permiso.
4. El comerciante debe activar el App Embed en su tema.

## Límites

- VPN y redes móviles pueden dar una provincia incorrecta.
- El checkout sigue decidiendo el precio fiscal con la dirección del pedido.
- Sin `read_themes` no se puede indicar «Integración activa» / «Activación pendiente».
