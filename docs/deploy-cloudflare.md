# Despliegue en Cloudflare

Mismo esquema que `~/projects/avalon` (publicado en `avalon.jcoaks.workers.dev`): un solo Worker que sirve la web como assets estáticos y atiende `/api/*`, con un Durable Object por sala. Resultado esperado: `https://skullking.jcoaks.workers.dev`.

Estado: **desplegado** el 14 de diciembre de 2026 en `https://skullking.jcoaks.workers.dev` (prueba `smoke` superada contra producción). Antes de anunciarlo al público falta limitar la creación de salas (ver la revisión en `docs/changelog.html`). `wrangler deploy --dry-run` compila el Worker y empaqueta los assets sin errores. El despliegue real necesita la cuenta de Cloudflare y la autorización del dueño del proyecto.

## Requisitos

- Cuenta de Cloudflare con Workers y Durable Objects (los Durable Objects con SQLite están disponibles en el plan gratuito; confirmar límites vigentes en la documentación de Cloudflare antes de abrir al público).
- Node 22+, pnpm 9, `wrangler` 4 (dependencia de `apps/server`).

## Configuración (`apps/server/wrangler.jsonc`)

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "skullking",
  "main": "src/worker.ts",
  "compatibility_date": "2026-12-01",
  "durable_objects": {
    "bindings": [{ "name": "ROOMS", "class_name": "Room" }]
  },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["Room"] }],
  "observability": { "enabled": true },
  "assets": {
    "directory": "../web/dist",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*"]
  }
}
```

- El nombre de la clase de Durable Object y las migraciones no se cambian después del primer despliegue sin una migración nueva (`v2`, `renamed_classes`, etc.).
- El Worker solo ejecuta código en `/api/*`; el resto se sirve desde assets.
- No hay secretos en la v1: no hay cuentas, bases de datos externas ni claves de terceros.

## Primer despliegue

```sh
npx wrangler login
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test
pnpm build
pnpm --filter @skullking/server run deploy
BASE=https://skullking.jcoaks.workers.dev pnpm --filter @skullking/server smoke
```

`smoke` crea una sala, sienta 3 humanos por WebSocket más 1 bot y juega una partida de 5 rondas, incluida una desconexión y reconexión. Dura unos 40 s. Si falla, no se anuncia la URL.

Comprobación previa sin cuenta ni cambios en Cloudflare: `pnpm build && pnpm --filter @skullking/server exec wrangler deploy --dry-run --outdir /tmp/sk-dry`.

## Despliegue continuo (opcional, recomendado)

Un segundo flujo de GitHub Actions que corre al empujar a `main`, solo si el flujo `CI` pasó:

```yaml
name: Deploy
on:
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]
jobs:
  deploy:
    if: github.event.workflow_run.conclusion == 'success'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 24, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      - run: pnpm --filter @skullking/server run deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

El token de API se crea con la plantilla «Edit Cloudflare Workers» y se limita a la cuenta y al Worker. Se guarda solo como secreto del repositorio.

## Dominio propio (opcional)

Añadir a `wrangler.jsonc` una ruta o dominio personalizado cuando se decida: `"routes": [{ "pattern": "skullking.ejemplo.com", "custom_domain": true }]`. La zona debe estar en la misma cuenta de Cloudflare.

## Operación

| Tarea                      | Cómo                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------- |
| Ver registros              | `npx wrangler tail skullking` o el panel (observabilidad activada)                                |
| Revertir                   | Panel → Workers → Versiones, o `npx wrangler rollback`                                            |
| Salas atascadas            | Una alarma las borra tras 6 h sin actividad                                                       |
| Cambiar el estado guardado | Añadir un campo de versión al estado de la sala y migrar al cargar; no reutilizar formatos viejos |

## Seguridad en producción

- Límite de tamaño y de frecuencia de mensajes en el Durable Object (ver `stack.md`).
- Revisar el comportamiento de `Origin` en el WebSocket: aceptar solo el origen propio.
- Si la URL se hace pública, activar las reglas de límite de peticiones de Cloudflare sobre `POST /api/rooms` para evitar creación masiva de salas.
- Sin cookies ni datos personales: no hace falta aviso de privacidad más allá de decir que solo se guarda el nombre durante la partida.
