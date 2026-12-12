<div align="center">

<img src="readme-assets/banner.svg" width="100%" alt="Trama">

### Trama — Tareas de rediseño

Lista de tareas del rediseño por fases. Se conserva como registro del plan.

![Documento](https://img.shields.io/badge/documento-plan%20de%20tareas-12303F)

[README principal](README.md) · [Spec inicial](SPEC.md)

</div>

<img src="readme-assets/divider.svg" width="100%" alt="">

> [!NOTE]
> Las casillas reflejan el plan original y no se actualizaron tarea por tarea. El [README](README.md) describe lo que está desplegado.

> Estado: [ ] pendiente · [~] en curso · [x] hecho

<img src="readme-assets/divider.svg" width="100%" alt="">

## 🔒 FASE A — Seguridad

- [ ] A1: Eliminar modo demo en `AuthorityPanel.tsx`: si `!USER_POOL_ID || !USER_POOL_CLIENT_ID` mostrar `<EnvErrorScreen>` en lugar de entrar con `demo-token`.
- [ ] A2: Crear componente `EnvErrorScreen` que liste las variables faltantes y diga cómo configurarlas.
- [ ] A3: Configurar las 3 variables en Amplify (`aws amplifygen3 var set`) y redesplegar.
- [ ] A4: Verificar que `PATCH /reports/{id}` sin `Authorization` header devuelve 401 (curl sin token).

<img src="readme-assets/divider.svg" width="100%" alt="">

## 🎨 FASE B — Sistema de diseño

- [ ] B1: Instalar `lucide-react` y `@fontsource/inter`. Eliminar emojis de UI (mantener en datos/logs).
- [ ] B2: Reescribir `index.css`: variables CSS de tokens (claro y oscuro), `font-family: Inter`, reset base, clase `.dark` en `<html>`.
- [ ] B3: Reconfigurar `tailwind.config.js` para mapear colores a `var(--color-*)`.
- [ ] B4: Crear `src/theme/ThemeProvider.tsx`: leer localStorage (`trama-theme`), detectar `prefers-color-scheme`, aplicar `data-theme` en `<html>` antes del primer render (script inline en `index.html`).
- [ ] B5: Crear componentes base en `src/components/`:
  - `Card.tsx` — contenedor con `var(--color-card)`, `border-radius: 12px`, borde `var(--color-border)`
  - `Badge.tsx` — variantes: `high` (rojo), `amber` (ámbar), `neutral` (gris), `verified` (verde), `demo` (outline)
  - `Button.tsx` — variantes: `primary`, `secondary`, `ghost`; mínimo 44px alto
  - `BottomNav.tsx` — 5 ítems: Mapa, Alertas, Reportar (+), Ayuda, Perfil; solo móvil
  - `TopBar.tsx` — logo Trama, título de página, acciones derecha; solo PC
  - `ThemeToggle.tsx` — selector Claro / Oscuro / Sistema
  - `MapView.tsx` — wrapper de `MapContainer` con filtro oscuro en `.leaflet-tile-pane`
  - `Logo.tsx` — SVG inline del logo `>C Trama`
- [ ] B6: Crear `src/hooks/useTheme.ts` — expone `theme`, `setTheme`, `resolvedTheme`.

<img src="readme-assets/divider.svg" width="100%" alt="">

## 📱 FASE C — Móvil (< 768 px)

### C1 — Pantalla Bienvenida (`/`)
- [ ] C1a: Layout: logo Trama centrado, lema "Tu comunidad, mejor informada.", mini mapa de fondo (estático, sin interacción).
- [ ] C1b: Botón primario "Ver mapa como invitado" (ícono `Map`).
- [ ] C1c: Botón secundario "Iniciar sesión para reportar" (ícono `Lock`).
- [ ] C1d: Texto pie: ubicación detectada (ciudad + país).

### C2 — Mapa público (`/map`)
- [ ] C2a: `MapView` a pantalla completa con `BottomNav` superpuesto abajo.
- [ ] C2b: Barra de búsqueda arriba (ícono `Search`), chips de filtro: Todos / Verificado / Vía bloqueada.
- [ ] C2c: Banner amarillo "Incidente verificado cerca" con dirección y distancia (si hay reporte a < 500 m del GPS del usuario).
- [ ] C2d: Tarjeta inferior al tocar un marcador: tipo, dirección, hace cuánto, badge de estado, enlace "Ver detalles →".
- [ ] C2e: Marcadores redondos: `!` rojo (urgency 4-5), `…` ámbar (urgency 3 o sin clasificar), `?` gris (urgency 1-2). Leaflet `DivIcon`.
- [ ] C2f: Zonas con `Polygon` de borde punteado (color según prioridad predominante, fill opacity 0.08).
- [ ] C2g: Badge "DEMO - Chiclayo" visible cuando se muestran datos de muestra.

### C3 — Detalle del incidente (`/incident/:id`)
- [ ] C3a: Header con `← Detalle del incidente`, badges de estado (Verificado / Activo).
- [ ] C3b: Título del tipo, subtítulo con distrito y hace cuánto.
- [ ] C3c: `Card` de Confianza del sistema: número `XX/100`, desglose (IA, comunidad, datos externos), aviso si `classifiedBy === 'rules'`.
- [ ] C3d: Línea de tiempo de evidencia ciudadana (hora, texto breve de cada contribución).
- [ ] C3e: Bloque "Qué observó la IA" con disclaimer si no hay imagen.
- [ ] C3f: Botón "Yo también lo veo" (ícono `Eye`, suma confirmación).
- [ ] C3g: Botón "Ya no hay agua" (ícono `CheckCircle`, marca resolución ciudadana).

### C4 — Cámara, paso 1/3 (`/report` step 1)
- [ ] C4a: Header "Nueva evidencia · PASO 1 DE 3 · FOTO".
- [ ] C4b: Área de cámara (zona oscura con ícono `Camera`, texto guía).
- [ ] C4c: GPS estado: "GPS obtenido · precisión ±12 m" con ícono `MapPin`.
- [ ] C4d: Botón "Tomar foto" (cámara) + botón "Galería" separado.
- [ ] C4e: Aviso: "Si no puedes, puedes añadir una foto más tarde."

### C5 — Datos del reporte, paso 2/3 (`/report` step 2)
- [ ] C5a: Header "Confirma tu reporte · PASO 2 DE 3 · INFORMACIÓN".
- [ ] C5b: Selector de tipo: grid 2×2 con íconos lucide — Calle inundada (`Waves`), Vía bloqueada (`TriangleAlert`), Huaico (`Mountain`), Puente dañado (`Minus`).
- [ ] C5c: "Ubicación del reporte": dirección inferida del GPS + "Precisión ±X m · ajustar ubicación".
- [ ] C5d: `textarea` "Descripción opcional".
- [ ] C5e: Toggle "Hay personas en peligro" (ícono `UserX`, color rojo cuando activo).
- [ ] C5f: Botón "Enviar y analizar" (ícono `Send`).
- [ ] C5g: Pie: "No publiques datos personales ni rostros."

### C6 — Análisis, paso 3/3 (`/report` step 3)
- [ ] C6a: Header "Revisando tu reporte · PASO 3 DE 3 · VERIFICACIÓN".
- [ ] C6b: Ícono animado `Waves` grande, texto "Tu reporte quedó guardado. Estamos revisando las evidencias."
- [ ] C6c: Lista de pasos con estado (ícono `Check` verde / spinner):
  - Foto recibida
  - Analizando la imagen
  - Buscando reportes cercanos
  - Consultando señales externas
- [ ] C6d: Botón "Volver al mapa" habilitado desde el inicio.
- [ ] C6e: Pie: "Si no responde, conservaremos el reporte para verificarlo."

### C7 — Resultado (`/report` done)
- [ ] C7a: Header "Resultado del análisis".
- [ ] C7b: Badge de prioridad (ej. "Prioridad: 53").
- [ ] C7c: Título generado por IA ("La imagen muestra agua").
- [ ] C7d: Resumen en texto del análisis.
- [ ] C7e: "Tu aporte ya está en el mapa" con texto de impacto.
- [ ] C7f: Botón "Ver incidente en el mapa" (ícono `Map`).
- [ ] C7g: Enlace "Reportar otro incidente".
- [ ] C7h: **Sin mostrar reportId al usuario.**

<img src="readme-assets/divider.svg" width="100%" alt="">

## 🖥️ FASE D — PC (≥ 1024 px)

### D1 — Monitor de incidentes (`/monitor`)
- [ ] D1a: `TopBar` con logo, "Lambayeque, Perú", "Modo demo", selector de tema.
- [ ] D1b: Título "Monitor de incidentes", subtítulo con última actualización.
- [ ] D1c: 3 KPI `Card`s: Incidentes en la zona / Confirmados por vecinos / Sin actualización reciente.
- [ ] D1d: Grid 2 columnas: izquierda mapa (60%), derecha lista "Incidentes recientes" (40%).
- [ ] D1e: Lista con distritos agrupados, badge de prioridad, descripción corta, hace cuánto.
- [ ] D1f: Leyenda del mapa abajo: Prioritario / Por verificar / Sin novedad.
- [ ] D1g: Al clicar un incidente en la lista, centrar mapa y abrir panel de detalle.

### D2 — Detalle PC (`/incident/:id` en PC)
- [ ] D2a: Layout 2 columnas: contenido izquierda, panel "Fuentes oficiales" derecha.
- [ ] D2b: Breadcrumb "← Volver al monitor".
- [ ] D2c: Título grande, badges de estado, botón "Compartir ficha" (ícono `Share2`).
- [ ] D2d: Sección "Evidencia ciudadana": línea de tiempo con hora, descripción breve.
- [ ] D2e: Bloque "Por qué aparecen juntos": explicación de agrupación.
- [ ] D2f: Panel derecho "Fuentes oficiales": reporte preliminar con número, fecha, enlace "Leer reporte del COEN ↗" (con badge "Ejemplo").
- [ ] D2g: Panel derecho "Última observación de ejemplo": fecha, texto.
- [ ] D2h: Modal "Compartir ficha": título, descripción breve, campo de enlace copiable, botón "Copiar enlace" (ícono `Copy`), botón "Cerrar". Usar Web Share API si disponible.

### D3 — Panel autoridades PC (`/authority`)
- [ ] D3a: Reporte seleccionado resaltado con borde `var(--color-primary)` en la lista.
- [ ] D3b: Toast al guardar cambio de estado: "Estado actualizado" + botón "Deshacer" (5 s para revertir).
- [ ] D3c: Lógica de Deshacer: guardar estado anterior, llamar PATCH de vuelta si el usuario presiona "Deshacer" antes del timeout.
- [ ] D3d: Login: si `!USER_POOL_ID || !USER_POOL_CLIENT_ID` → `<EnvErrorScreen>` (Fase A).

<img src="readme-assets/divider.svg" width="100%" alt="">

## 🧩 FASE E — Resto

- [ ] E1: Pantalla Alertas (`/alerts`) móvil: lista de alertas de zonas suscritas, tabs Todas / Activas / Resueltas, preferencias de zona.
- [ ] E2: Pantalla Ayuda (`/help`) móvil: mapa con marcadores de puntos de ayuda (albergues, centros de salud), lista "Cerca de tu ubicación", ficha con "Cómo llegar" (abre Google Maps).
- [ ] E3: Pantalla Sin conexión: detectar `navigator.onLine`, mostrar cola de reportes pendientes en IndexedDB, botón "Reintentar envío".
- [ ] E4: Pantalla Perfil (`/profile`) móvil: mis reportes, mis zonas, `ThemeToggle`, lista de emergencias.
- [ ] E5: Cola offline: `src/lib/offlineQueue.ts` con IndexedDB (idb-keyval o nativo), reintentar al recuperar conexión con `window.addEventListener('online')`.
- [ ] E6: Estadísticas PC: gráficos simples (Chart.js o recharts) de incidentes por día y por tipo.
- [ ] E7: Configurar variables de entorno en Amplify y redesplegar (Fase A3 completa).
- [ ] E8: Pruebas de contraste: script que comprueba ratios 4.5:1 en combinaciones texto/fondo.

<img src="readme-assets/divider.svg" width="100%" alt="">

## Notas transversales

- Cada componente nuevo vive en `src/components/` o `src/pages/`.
- Tipos compartidos siguen en `src/types.ts`.
- Al terminar cada Fase: `npm run build` local → `aws amplifygen3 deploy` → revisar en 390 px y 1440 px en claro y oscuro.
- Nunca hardcodear colores en JSX/TSX. Usar clases Tailwind que mapean a tokens o `style={{ color: 'var(--color-*)' }}`.

<div align="center">

<img src="readme-assets/divider.svg" width="100%" alt="">

[Volver al README principal](README.md)

</div>
