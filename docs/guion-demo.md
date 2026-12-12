<div align="center">

<img src="../readme-assets/banner.svg" width="100%" alt="Trama">

### Guion de demo — Trama (3 minutos)

Recorrido de 3 minutos por el sitio público, el reporte con foto y el panel de autoridades.

![Duración](https://img.shields.io/badge/duración-3%20min-007D71) ![Sitio](https://img.shields.io/badge/sitio-CloudFront-232F3E)

[Abrir el sitio](https://d3bprxm4jlko26.cloudfront.net) · [README principal](../README.md)

</div>

<img src="../readme-assets/divider.svg" width="100%" alt="">

Sitio: https://d3bprxm4jlko26.cloudfront.net · Abrir en ventana privada para evitar la caché.

**Antes de empezar:**
- Celular (o Chrome a 390 px) en `/` con el tema Sistema.
- PC con `/autoridades` en otra pestaña, todavía sin iniciar sesión.
- Una foto del día tomada con el celular, para que pase la revisión.

**Datos que aparecen:**
- Las fichas de **SINPAD** son registros oficiales reales. El más reciente de Lambayeque es de enero de 2024 y está cerrado en la fuente.
- La ficha de **Saña** viene de la copia archivada del reporte COEN n.º 1222. Sus dos observaciones vecinales son **Ejemplo**.
- Los **puntos de ayuda** son **Ejemplo**.

<img src="../readme-assets/divider.svg" width="100%" alt="">

## 🌊 0:00 – 0:30 · El problema

> "En Lambayeque, con El Niño costero, una inundación aparece en un registro de INDECI, en mensajes de vecinos y en fotos sueltas. Nadie sabe qué es oficial ni qué es reciente. Trama junta todo en una ficha por incidente y deja ver la fuente de cada dato."

En el celular, en la portada, tocar **Ver mapa como invitado**.

<img src="../readme-assets/divider.svg" width="100%" alt="">

## 📸 0:30 – 1:30 · Reporte ciudadano

1. Tocar **+ Reportar**. El paso 1 muestra "GPS obtenido · precisión ±X m".
2. **Galería** → elegir la foto del día. En el paso 2 aparece "Fecha de toma según la foto…":
   > "Leemos los metadatos de la foto original antes de comprimirla, porque al comprimir se pierden."
3. Elegir **Calle inundada**, ajustar el pin y escribir una línea de descripción.
4. **Enviar y analizar** → **Reporte recibido** con la etiqueta **Foto sin alertas**.
   > "El servidor revisa la fecha de toma, si la foto fue editada, si su GPS coincide con el reporte y si la foto se repite. Una foto de hace un mes se rechaza; una editada con Photoshop queda como sospechosa y baja la confianza. La copia pública sale sin metadatos ni GPS."
5. **Ver el mapa** → el reporte aparece como marcador pequeño, pendiente de corroborar.
   > "En el mapa público el reporte no muestra descripción ni ubicación exacta: solo tipo, urgencia y una posición aproximada de unos 110 metros."

<img src="../readme-assets/divider.svg" width="100%" alt="">

## 🗺️ 1:30 – 2:15 · Mapa y ficha (PC)

1. En PC, abrir `/mapa`. Señalar el aviso verde **SINPAD (INDECI): última consulta correcta**, las tarjetas de resumen y los marcadores con **!**, **…** y **?**.
   > "Los registros de SINPAD llegan solos cada 30 minutos desde AWS, sin duplicados. Los expedientes que SINPAD da por cerrados aparecen en gris: un expediente cerrado no garantiza que el riesgo terminó."
2. Abrir **Lluvias intensas — Saña** → **Ver ficha completa**.
   - **Fuentes oficiales:** reporte COEN n.º 1222 con **Ver el original**.
   - **Línea de tiempo:** cada registro con su etiqueta: **Oficial**, **Ejemplo** o **Trama**.
   - **Confianza 70/100:** las observaciones de **Ejemplo** no suman. La fórmula está a la vista.
3. **Compartir ficha** → **Copiar enlace**.
4. Cambiar a **Oscuro** con el selector de la barra superior.

<img src="../readme-assets/divider.svg" width="100%" alt="">

## 🔐 2:15 – 3:00 · Panel de autoridades

1. Pestaña `/autoridades`. Explicar que no tiene enlace desde la app ciudadana y que los buscadores no lo indexan. Entrar con el usuario de autoridad de la demo; las credenciales se dan aparte, no en este documento.
2. Seleccionar el reporte recién creado. Se resalta y muestra la descripción completa, las coordenadas exactas, "**Evaluación automática por reglas**", la revisión de la foto y su copia sin metadatos.
3. **Atendido** → aviso "Marcado como atendido". **Resuelto** → aviso con **Deshacer** → tocar **Deshacer** → "Devuelto a Atendido".
   > "Sin sesión, la API responde 401 a estas rutas. El detalle privado nunca llega al mapa público."

Cierre:
> "Todo corre en AWS: CloudFront y S3 para el sitio; API Gateway, Lambda y DynamoDB para los datos; EventBridge para la ingesta oficial; Cognito para las autoridades. Lo que todavía es ejemplo, lo decimos en pantalla."

> [!TIP]
> **Si algo falla en vivo**, sigue con estas salidas:

**Si algo falla en vivo:**
- **SINPAD no responde:** el monitor muestra el aviso ámbar y se sigue viendo la última información válida. Es parte de la demo.
- **No hay conexión al enviar:** el reporte queda en **Perfil › Pendientes** con contador, reintento automático (hasta 5 veces) y **Descartar**.

<div align="center">

<img src="../readme-assets/divider.svg" width="100%" alt="">

[Volver al README principal](../README.md)

</div>
