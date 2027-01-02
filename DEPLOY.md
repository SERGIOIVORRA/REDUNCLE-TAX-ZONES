# Despliegue de Reduncle Tax Zones

## Repositorio

- GitHub: `https://github.com/SERGIOIVORRA/REDUNCLE-TAX-ZONES`
- Código de la app: carpeta `reduncle-tax-zones`

## Disco persistente de Render

1. Crea un disco persistente en el servicio de Render.
2. Anota la ruta de montaje, por ejemplo `/var/data`.
3. Configura la variable `PERSISTENT_DISK_PATH` con esa ruta exacta.
4. La base de datos SQLite se creará en `$PERSISTENT_DISK_PATH/reduncle-tax-zones.sqlite`.

En producción, si `PERSISTENT_DISK_PATH` no existe o no es escribible, el servidor se detiene. No usa almacenamiento temporal.

En desarrollo local, si no hay disco persistente, se usa `prisma/dev.sqlite`.

## Variables de entorno en Render

Obligatorias:

| Variable | Uso |
| --- | --- |
| `SHOPIFY_API_KEY` | Client ID de la app |
| `SHOPIFY_API_SECRET` | Client secret de la app |
| `SCOPES` | `write_products,write_metaobjects,read_metaobjects,write_metaobject_definitions,write_discounts,read_discounts,write_validations,read_validations,write_app_proxy` |
| `SHOPIFY_APP_URL` | URL pública HTTPS del servicio Render |
| `NODE_ENV` | `production` |
| `PERSISTENT_DISK_PATH` | Ruta de montaje del disco |
| `TOKEN_ENCRYPTION_KEY` | Clave hex de 64 caracteres para AES-256-GCM |

Opcionales:

| Variable | Uso |
| --- | --- |
| `PORT` | Render la inyecta automáticamente |
| `DATABASE_URL` | Solo si quieres forzar la ruta SQLite |

No guardes `TOKEN_ENCRYPTION_KEY` junto a la base de datos ni en Git.

## Copia de seguridad

1. Detén escrituras o haz snapshot del disco de Render.
2. Copia `reduncle-tax-zones.sqlite`.
3. Conserva `TOKEN_ENCRYPTION_KEY` en un gestor de secretos distinto.
4. Sin esa clave no se podrán descifrar los tokens cuando el cifrado esté activo.

## Shopify

Cuando Render asigne la URL pública:

1. Actualiza `application_url` y `redirect_urls` en `shopify.app.toml`.
2. Ejecuta `shopify app deploy`.
3. Instala la app en la tienda de desarrollo.

## Comprobación

`GET /health` debe devolver `ok: true` sin exponer secretos.

Páginas públicas, sin login:

- `https://reduncle-tax-zones.onrender.com/privacidad`
- `https://reduncle-tax-zones.onrender.com/soporte`
- `https://reduncle-tax-zones.onrender.com/condiciones`

El plan de pago no necesita una variable de entorno nueva. `test: true` solo se usa cuando Shopify marca la tienda como `partnerDevelopment`.
