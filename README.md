# Finanzas

App simple para anotar gastos e ingresos y ver gráficos. Es una web app instalable (PWA):
funciona sin internet y los datos quedan guardados solo en el teléfono.

## Instalarla en el iPhone
1. Abrí el link de la app en **Safari**.
2. Tocá **Compartir** → **Agregar a pantalla de inicio**.

## Archivos
- `index.html`, `styles.css`, `app.js`: la app (sin dependencias ni build).
- `manifest.webmanifest`, `sw.js`, `icons/`: lo que la hace instalable y offline.

Para probarla en la compu: `python3 -m http.server` y abrir http://localhost:8000
