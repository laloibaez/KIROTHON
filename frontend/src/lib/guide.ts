/**
 * Guía «Qué hacer»: antes, durante y después. Basada en recomendaciones públicas de INDECI y CENEPRED.
 * Fotos opcionales (public/guia/LEEME.txt).
 */
export type HazardId = 'inundacion' | 'huaico' | 'lluvias' | 'sismo';
export interface GuidePhoto { src: string; alt: string; credit: string }
export interface Hazard { id: HazardId; name: string; tagline: string; signs: string[]; before: string[]; during: string[]; after: string[]; never: string[]; photo?: GuidePhoto }

export const HAZARDS: Hazard[] = [
  {
    id: 'inundacion', name: 'Inundación y desborde de río',
    tagline: 'El agua sube rápido y arrastra. Salir a tiempo importa más que salvar cosas.',
    signs: ['Lluvia fuerte y continua, aquí o río arriba', 'El río o la acequia sube o baja turbio y con ramas', 'Las calles acumulan agua y los desagües rebalsan', 'Aviso de autoridades o de tu municipalidad'],
    before: ['Conoce la ruta de evacuación y la zona alta más cercana; ensáyala en familia', 'Ten lista la mochila de emergencia y copias de documentos en bolsa hermética', 'Limpia techos, canaletas y desagües; no botes basura a acequias ni canales', 'Acuerda un punto de reunión fuera de la zona inundable', 'Sube a una repisa alta lo que no puedas perder'],
    during: ['Evacúa a zona alta de inmediato si te lo indican o si el agua sube', 'Corta luz y gas antes de salir, solo si es seguro', 'No cruces calles inundadas, ríos ni puentes con agua: 15 cm de agua en movimiento pueden derribar a una persona', 'Aléjate de cables caídos y postes', 'Lleva a niños, mayores y mascotas; ayuda a tus vecinos si es seguro'],
    after: ['Regresa solo cuando la autoridad diga que es seguro', 'No pises agua estancada: trae aguas servidas, vidrios o cables', 'Hierve o clora el agua y desecha alimentos que tocó el agua', 'Revisa que la instalación eléctrica esté seca antes de conectarla', 'Vacía recipientes con agua para evitar zancudos (dengue); reporta daños al 115'],
    never: ['Cruzar a pie o en moto una calle con corriente', 'Volver por objetos cuando ya estás a salvo', 'Tocar interruptores con las manos mojadas'],
  },
  {
    id: 'huaico', name: 'Huaico y derrumbe',
    tagline: 'Un huaico baja por la quebrada con piedras y lodo, casi sin aviso. No intentes ganarle por el mismo cauce.',
    signs: ['Ruido fuerte como de camiones o trueno cerca de la quebrada', 'La quebrada se seca de golpe o baja lodo', 'Grietas nuevas en el cerro o en pistas; caída de piedras', 'Lluvias intensas en la parte alta de la cuenca'],
    before: ['Averigua si tu casa está en una quebrada o al pie de una ladera inestable', 'No construyas ni siembres dentro del cauce o al pie del cerro', 'Ubica rutas de evacuación a lugares altos, lejos de quebradas', 'Participa en simulacros y acuerda una señal de alarma con tus vecinos', 'Mantén lista la mochila de emergencia'],
    during: ['Sal del cauce de costado y sube por la ladera', 'No cruces el cauce ni te quedes en puentes o badenes', 'En carretera con derrumbes, detente lejos de la ladera y no cruces tramos con material suelto', 'Avisa al 115 (INDECI) y a tus vecinos'],
    after: ['No regreses hasta que la autoridad lo autorice: pueden venir más oleadas', 'Aléjate de laderas con grietas y de estructuras dañadas', 'Los escombros pueden esconder cables y gas: no los muevas sin ayuda', 'Reporta vías bloqueadas y personas atrapadas; no entres tú a rescatar'],
    never: ['Quedarte a mirar o grabar el huaico', 'Cruzar el cauce en vehículo', 'Acampar o estacionar dentro de una quebrada seca'],
  },
  {
    id: 'lluvias', name: 'Lluvias intensas',
    tagline: 'En la costa norte, con El Niño costero, unas horas de lluvia fuerte bastan para dejar calles intransitables.',
    signs: ['Aviso de SENAMHI o del COEN', 'Cielo muy cargado y lluvia sin pausa durante horas', 'Calles que no drenan y techos con filtraciones', 'Sube el nivel de acequias o drenes cercanos'],
    before: ['Revisa y refuerza el techo; asegura calaminas y esteras', 'Limpia canaletas, bajantes y sumideros de tu cuadra', 'Prepara linterna, radio a pilas, botiquín y agua para al menos tres días', 'Revisa el pronóstico antes de viajar o enviar a los niños al colegio', 'Guarda documentos en bolsa hermética'],
    during: ['Quédate en un lugar seguro y alto; no salgas si no es necesario', 'Si manejas, ve despacio y evita calles anegadas', 'Desconecta aparatos si hay filtraciones y aléjate de paredes mojadas o agrietadas', 'Infórmate solo por canales oficiales (INDECI, COEN, SENAMHI, municipalidad)', 'Si el agua entra a tu casa, sube a un nivel alto y prepárate para evacuar'],
    after: ['Revisa grietas en paredes y techos antes de entrar a cuartos afectados', 'Seca y ventila los ambientes; el moho enferma', 'Elimina agua estancada para evitar zancudos', 'Reporta daños a tu municipalidad o al 115 y toma fotos para tus trámites'],
    never: ['Caminar por calles con cables caídos', 'Refugiarte bajo árboles o postes', 'Usar velas junto a cortinas o colchones si se corta la luz'],
  },
  {
    id: 'sismo', name: 'Sismo',
    tagline: 'Dura segundos. Lo que hagas al inicio protege tu cabeza; lo que hagas después protege a todos.',
    signs: ['Movimiento o ruido repentino; objetos que caen', 'Tras un sismo fuerte en la costa, el mar se retira o ruge: posible tsunami', 'Réplicas durante las horas siguientes'],
    before: ['Identifica zonas seguras en casa, colegio y trabajo (columnas, muros, bajo mesas firmes)', 'Fija repisas, espejos y objetos pesados a la pared', 'Aprende a cortar luz, agua y gas', 'Si vives en la costa, conoce la ruta de evacuación por tsunami', 'Prepara la mochila y practica simulacros'],
    during: ['Agáchate, cúbrete la cabeza y sujétate, lejos de ventanas', 'No corras ni uses ascensores; no salgas durante el movimiento', 'En la calle, aléjate de cables, postes, fachadas y cornisas', 'Si manejas, detente en lugar abierto, lejos de puentes y postes', 'En la costa: si el sismo fue fuerte y largo, ve a zona alta sin esperar alerta'],
    after: ['Evacúa con calma a un lugar abierto; ojo con las réplicas', 'Revisa heridos y pide ayuda al 106 (SAMU) o 116 (Bomberos)', 'Si hueles gas, abre ventanas, no prendas fósforos ni interruptores y sal', 'Usa mensajes de texto en vez de llamadas para no saturar las líneas', 'No vuelvas a un edificio dañado hasta que lo revise un especialista'],
    never: ['Usar el ascensor', 'Quedarte bajo marcos de puertas sin una columna firme', 'Volver a la costa si hay alerta de tsunami'],
  },
];
export const BACKPACK: string[] = ['Agua potable para al menos 3 días', 'Alimentos no perecibles y abrelatas', 'Linterna y pilas de repuesto', 'Radio a pilas', 'Botiquín y medicinas de uso diario', 'Copias de documentos en bolsa hermética', 'Silbato para pedir ayuda', 'Ropa de abrigo, poncho para lluvia y botas', 'Mascarillas, jabón y alcohol', 'Efectivo en billetes y monedas pequeñas', 'Cargador portátil y lista de teléfonos en papel', 'Cobija y bolsas de plástico resistentes'];
export const EMERGENCY_NUMBERS = [
  { number: '115', name: 'INDECI · Defensa Civil', note: 'Reportar emergencias por lluvias, huaicos e inundaciones' },
  { number: '105', name: 'Policía Nacional', note: 'Peligro inmediato, robos, accidentes' },
  { number: '116', name: 'Bomberos', note: 'Incendios, rescates, derrumbes' },
  { number: '106', name: 'SAMU', note: 'Atención médica de emergencia' },
  { number: '113', name: 'Infosalud (MINSA)', note: 'Orientación en salud' },
];
export const OFFICIAL_LINKS = [
  { name: 'INDECI', url: 'https://www.gob.pe/indeci', note: 'Guías de preparación, simulacros y reportes' },
  { name: 'CENEPRED', url: 'https://www.gob.pe/cenepred', note: 'Prevención y reducción del riesgo' },
  { name: 'SENAMHI', url: 'https://www.senamhi.gob.pe/', note: 'Avisos meteorológicos e hidrológicos' },
  { name: 'IGP', url: 'https://www.igp.gob.pe/', note: 'Sismos reportados' },
  { name: 'ENFEN', url: 'https://www.gob.pe/enfen', note: 'Comunicados sobre El Niño costero' },
  { name: 'DHN (Marina de Guerra)', url: 'https://www.dhn.mil.pe/', note: 'Alertas de tsunami' },
];
