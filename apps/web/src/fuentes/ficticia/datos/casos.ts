/**
 * Lo que la demo de siempre no enseña, uno a la vez, con `?caso=`. Solo existe en el prototipo: en la app sale de los datos.
 * `inversor`: el inversor se para (Taller Herrera, y la villa del cliente con el estado «Falla»). `sinlink`: Casa Piantini no tiene Electsun Link y nadie ha medido nada.
 * `noentro`: el servidor rechazó dos cosas. `sinespacio`: el aparato está lleno. `sinabrir`: la visita nunca se bajó con señal. `sinlector`: la cámara no lee códigos. `sinrevisar`: nadie ha aprobado el orden del corte.
 * `suelto`: hay luz en la calle, pero el inversor de Villa Naco se soltó de ella hace 11 minutos y la casa va con el sol y la batería. No es un corte ni una falla.
 * Las casas del cliente: `nuevo`, encendida ayer; `huecos`, con días a medio leer; `sinbateria`, Villa Naco sin batería; `sintarifa`, nadie ha dicho a cuánto está el kWh; `sinpapeles`, sin visitas, cotizaciones, facturas ni documentos; `debe`, con dos facturas del plan por pagar. Sin calle es Finca Jamao, y sin conexión, `?senal=no`.
 * `respaldo`: la batería de Villa Naco solo entra cuando se va la luz: llena y quieta es lo normal.
 * `grandes`: seis plantas más en la flota, de 96 a 1,800 paneles y de uno a veinte inversores (`plantas.ts`).
 * `sinvisitas`: el técnico no tiene nada puesto. `lejos`: lo próximo es dentro de varios días. `corta`: dos visitas de diez minutos seguidas. `poco`: dos técnicos y dos problemas.
 * Las casas del cliente: `estreno`, encendida hoy (solo en la app); `nuevo`, encendida ayer; `huecos`, con días a medio leer; `sinbateria`, Villa Naco sin batería; `sintarifa`, nadie ha dicho a cuánto está el kWh; `sinpapeles`, sin visitas, cotizaciones, facturas ni documentos. Sin calle es Finca Jamao, y sin conexión, `?senal=no`.
 */
export const CASOS = [['', 'Ninguno'], ['inversor', 'Inversor parado'], ['sinlink', 'Sin Link'], ['suelto', 'Desconectado de la red'], ['estreno', 'Conectada hoy'], ['nuevo', 'Un día de datos'], ['huecos', 'Ratos sin leer'], ['sinbateria', 'Sin batería'], ['sintarifa', 'Sin tarifa'], ['sinpapeles', 'Sin papeles'], ['debe', 'Facturas por pagar'], ['respaldo', 'Batería de respaldo'], ['sinvisitas', 'Sin visitas'], ['lejos', 'Visita lejos'], ['corta', 'Visitas cortas'], ['poco', 'Oficina pequeña'], ['grandes', 'Plantas grandes'], ['noentro', 'Algo no entró'], ['sinespacio', 'Sin espacio'], ['sinabrir', 'Visita sin bajar'], ['sinlector', 'No lee códigos'], ['sinrevisar', 'Corte sin revisar']] as const
export type CasoDemo = Exclude<(typeof CASOS)[number][0], ''>
const pide = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('caso')
export const CASO: CasoDemo | null = CASOS.some(([id]) => id && id === pide) ? (pide as CasoDemo) : null
/** Cambiarlo rehace los datos: se vuelve a cargar. */
export const ponerCaso = (c: string) => { const p = new URLSearchParams(location.search); c ? p.set('caso', c) : p.delete('caso'); location.search = `?${p}` }
