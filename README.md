# Finanzas

App simple para anotar gastos e ingresos y ver gráficos. Es una web app instalable (PWA):
funciona sin internet y, con una cuenta, sincroniza los datos con Supabase para verlos
desde cualquier dispositivo.

## Instalarla en el iPhone
1. Abrí el link de la app en **Safari**.
2. Tocá **Compartir** → **Agregar a pantalla de inicio**.

## Datos en la nube
- Proyecto de Supabase `financias` (región São Paulo). Tablas `transactions` y `profiles`,
  con reglas de seguridad (RLS) para que cada usuario vea solo lo suyo.
- La app guarda primero en el teléfono y sube los cambios cuando hay internet.
- La clave que está en `app.js` es la pública (publishable): es segura de exponer.

## Archivos
- `index.html`, `styles.css`, `app.js`: la app (sin dependencias ni build).
- `manifest.webmanifest`, `sw.js`, `icons/`: lo que la hace instalable y offline.
- `vendor/supabase.js`: cliente de Supabase (supabase-js 2.120.0, licencia MIT).

Para probarla en la compu: `python3 -m http.server` y abrir http://localhost:8000
