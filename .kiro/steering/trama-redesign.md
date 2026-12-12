# Trama — Rediseño UI/UX

## Nombre del producto
**Trama** (antes AlertaNiño). Logo: `>C Trama` con acento tipográfico en el símbolo `>C`.

## Stack frontend
React 18 + Vite + TypeScript + Tailwind CSS v3 + lucide-react + react-leaflet

## Fases de trabajo

### Fase A — Seguridad
- Eliminar modo demo (`demo-token`). Si faltan vars de entorno, mostrar pantalla de error.
- Configurar VITE_API_URL, VITE_USER_POOL_ID, VITE_USER_POOL_CLIENT_ID en Amplify.
- Verificar que PATCH /reports sin token devuelve 401.

### Fase B — Sistema de diseño (tokens + temas)
- Variables CSS en :root / [data-theme="dark"].
- ThemeProvider con localStorage + prefers-color-scheme.
- Tailwind configurado para leer variables CSS.
- Inter como fuente principal.
- Componentes base: Card, Badge, Button, BottomNav, TopBar, ThemeToggle, MapView.

### Fase C — Móvil (< 768 px), pantallas 1-7
1. Bienvenida
2. Mapa con buscador + filtros + aviso cercano + tarjeta inferior
3. Detalle: confianza, evidencias, "Yo también lo veo"
4. Cámara paso 1/3
5. Datos paso 2/3
6. Análisis paso 3/3
7. Resultado sin ID

### Fase D — PC (≥ 1024 px)
- Monitor: 3 KPI cards + mapa izquierda + lista derecha
- Detalle: línea de tiempo, fuentes oficiales, Compartir ficha (modal)
- Panel autoridades: toast al guardar, Deshacer en resuelto, reporte resaltado

### Fase E — Resto
- Pantallas 8-12 móvil (Alertas, Ayuda, Sin conexión, Perfil, Ficha punto)
- Cola offline IndexedDB
- Estadísticas e Historial PC

## Reglas de diseño
- CERO colores hardcodeados en componentes. Solo `var(--color-*)` o clases Tailwind mapeadas a tokens.
- Botones mínimo 44px alto.
- Border-radius tarjetas: 12px.
- Íconos: lucide-react únicamente (sin emojis en UI).
- Mapa oscuro: `filter: invert(1) hue-rotate(180deg)` SOLO sobre `.leaflet-tile-pane`. Los marcadores NO reciben el filtro.
- Transiciones: `transition: color 200ms, background 200ms`. Respetar `prefers-reduced-motion`.
- Contraste mínimo 4.5:1 en texto normal.

## Tokens de color
### Claro
- `--color-bg`: #F3F7F8
- `--color-card`: #FFFFFF
- `--color-border`: #DCE5E8
- `--color-text`: #12303F
- `--color-text-soft`: #5B6B7A
- `--color-primary`: #007D71
- `--color-primary-fg`: #FFFFFF

### Oscuro
- `--color-bg`: #0C1E28
- `--color-card`: #12303F
- `--color-border`: #234756
- `--color-text`: #E8F1F3
- `--color-text-soft`: #9DB3BD
- `--color-primary`: #2BB5A5
- `--color-primary-fg`: #0C1E28

### Prioridad (ambos temas)
- Alta: `--color-priority-high` / `--color-priority-high-bg`
- Por corroborar: `--color-priority-amber` / `--color-priority-amber-bg`
- Sin novedad: `--color-priority-neutral` / `--color-priority-neutral-bg`

## Honestidad en datos
- Datos de muestra etiquetados "Ejemplo" con badge visible.
- Si classifiedBy === "rules": mostrar "Evaluación automática por reglas".
- Barra de confianza con fórmula documentada; factor sin dato = "no disponible".
- NO inventar fuentes COEN/INDECI; mostrar "Modo demo" cuando no hay datos oficiales.

## Rutas (React Router o estado interno)
- `/` — Bienvenida
- `/map` — Mapa público
- `/incident/:id` — Detalle
- `/report` — Flujo reporte (3 pasos)
- `/alerts` — Alertas
- `/help` — Puntos de ayuda
- `/profile` — Perfil / tema
- `/authority` — Panel autoridades (protegido)
- `/monitor` — Monitor PC (protegido)
