# Auditoría interna 4

26 de diciembre de 2026, sobre `4d1d7ed`. Alcance: lo añadido desde `20af4db` en `apps/api`, `packages/contracts`, `packages/instalacion` y `apps/web/src/{fuentes/real,datos,entrada}`. Hecha por un agente que no escribió el código.

**Recuento: 0 críticos, 5 importantes, 4 menores.** Dos menores están sin reproducir y se dice en su fila.

## Cómo se probó

- Copia limpia del commit, con PGlite en memoria y datos de la demostración. No se tocó la demo en marcha ni ningún inversor.
- Guiones en `aud4/`. **Cada prueba pasa cuando el fallo existe.** En `aud4-costo`, solo la de energía busca un fallo; las otras tres miden.
- Para repetirlos: copiar `aud4/api/*` a `apps/api/test/` y `aud4/web/*` a `apps/web/pruebas/`, y lanzar `vitest run --maxWorkers=1 <archivo>`. `aud4/corre.sh` es el lanzador que usé, con la ruta de mi copia.
- Los tiempos son de la Legion con PGlite, que corre dentro del mismo proceso.

## Críticos

Ninguno.

## Importantes

| # | Dónde | Qué pasa y con qué entrada | Cómo se reproduce | Arreglo más pequeño |
|---|---|---|---|---|
| I1 | `apps/api/src/consultas/quien-va.ts:43-93`, `servidor.ts:114-119`, `consultas/sistemas.ts:23-26` | **Una visita vieja devuelve la entrada a la casa, sin límite de tiempo.** A un técnico le quitan una visita que nunca empezó. 370 días después, cerrada ya por otro, la casa le da 404. Manda `POST /visitas/:id/empezar` con aquel id: 200, se le abre una visita aparte y vuelve a ver la casa, con el teléfono del cliente y las series. Si el cliente no ha puesto su clave, también saca el enlace para entrar por él. Con una cancelada hace 29 días pasa lo mismo: `empezar` la revive. Hace falta una cuenta de técnico viva y una llamada a propósito; por eso no va como crítico | `aud4-acceso` «B», dos pruebas | Un tope de días en `dondeAnota` (los 7 de la instalación valen). Que una visita aparte o recuperada deje escribir en ella, sin dar lectura de la casa ni el enlace de acceso |
| I2 | `apps/api/src/consultas/instalacion.ts:222-223` | **Quien tuvo la visita y nunca fue puede cambiar la ficha.** Desde una hora antes de que empiece quien sí fue, y hasta 24 h después, el técnico al que se la quitaron cambió la serie del inversor y el tipo de sistema, y anotó una lectura del medidor. Todo 200 y aplicado, aunque la casa le da 404. `docs/api-cambios-16.md:68` dice «el técnico que **empezó** una visita» | `aud4-acceso` «A» | En `ratos`, en vez de `laLlevo`: que la lleve o la acompañe, o que tenga un hecho suyo de llegada en ella |
| I3 | `apps/api/src/dominio/energia.ts:181-190`, `:207` y `:220` | **La energía que nadie midió se le apunta al sol.** Lo solar se saca restando y no tiene tope en lo que dieron los paneles. Aislado con planta eléctrica, un día sin sol: paneles 0 kWh, pero «del sol» 24 kWh, autonomía 100 % y RD$ 276 de ahorro. En la misma respuesta, `repartoEnergia.sinOrigen.casa` dice 24. La app usa el campo malo: el balance pinta 24 kWh del sol a la casa y «sin la calle» 100 %. También pasa con calle cuando los contadores no cuadran: paneles 2 kWh, solar 6. El generador se lee en Deye y LuxPower LXP. **El fallo es anterior a `20af4db`**; lo nuevo es que ahora la API se contradice | `aud4-costo` «energía» (por `/historia`), `aud4-energia` del servidor y de la web | Tope de lo solar en `pv` y lo que falte, sin origen. Autonomía y ahorro nulos si lo que falta pasa de un margen. Los días ya guardados hay que sumarlos otra vez |
| I4 | `apps/web/src/datos/hogar.ts:121-131` | **La app da por leído un día entero del que solo se leyó una hora.** El servidor manda `horasLeidas: 1` y el rato en `leido`; la tarjeta «La calle, 7 días» no los usa y pinta ese día con luz de 0 a 24, y lo cuenta entre los leídos. Las 23 horas sin leer salen como horas con luz | `aud4-calle` | Usar `puntos[].leido` y dejar la cuenta propia solo si falta el campo. En los de solo inyección, seguir sin juzgar la noche |
| I5 | `apps/api/src/consultas/instalacion.ts:173`, `:188-197` y `:214` | **La ficha queda distinta según el orden en que llegan los mismos cambios.** `docs/api-cambios-16.md:7` dice que da igual. Tres casos con dos resultados: añadir, quitar y corregir un equipo (queda o no queda); lo mismo con un string; y corregir un «otro» a batería (queda la batería con su serie, o el «otro» sin ella). Quitar no mira si hay algo posterior, y añadir sí. Un panel cambiado por otro y el tipo de sistema sí dan siempre lo mismo. La web aún no llama a estas rutas: conviene arreglarlo antes de conectarlas | `aud4-orden`, que prueba todos los órdenes | Una regla en los dos sentidos: lo quitado no vuelve al corregirlo después. Y mirar el tipo contra lo último dicho, no contra lo que hubiera al llegar |

## Menores

| # | Dónde | Qué pasa y con qué entrada | Cómo se reproduce | Arreglo más pequeño |
|---|---|---|---|---|
| m1 | `apps/web/src/fuentes/real/cola.ts:169-170` | Se quita una foto o se suelta una visita, que esperan unos segundos por si se deshace, y el reloj del teléfono se corrige 3 h atrás. **Toda la cola se para 3 h** y no se avisa: ni «sin internet» ni error. No se pierde nada. Con más de 24 días, `setTimeout` se desborda y daría vueltas sin parar (esto último, leído) | `aud4-cola` «A», con su control en «B» | Si `falta` pasa de la espera normal, darla por cumplida |
| m2 | `apps/web/src/fuentes/real/libreta.ts:42-45` | Dos pestañas: cada una guarda la libreta entera desde su memoria. Lo que anotó la primera sobre otra visita desaparece, también «la oficina la canceló» y con qué nombre la tiene el servidor. Es el I4 de la 3, que en la cola sí se arregló. El trabajo va por la cola y no se pierde | `aud4-cola` «C» | Releer del disco antes de guardar y cambiar solo esa visita |
| m3 | `apps/api/src/rutas/instalacion.ts:108-123` | `lecturaId` de una foto se guarda sin mirar que esa lectura exista y sea de ese sistema. Y sin `que`, la foto entra como `otra`: una placa mal etiquetada le llegaría al cliente con su serie | **Sin reproducir** | Comprobar la lectura y exigir `que` |
| m4 | `apps/api/src/rutas/sistemas.ts:65-95` | `PUT /sistemas/:id` con `strings` manda la lista entera sin versión: borraría un string que otra persona añadió después de leerla. La web de ahora no lo usa | **Sin reproducir** | Pedir la versión, como `PUT /instalacion` |

## Qué fue de la auditoría 3

Repetidas sus pruebas sobre `4d1d7ed`. **Los 2 críticos y los 9 importantes están arreglados**, con I2 mejorado y sin medir a tamaño real.

| # | Resultado |
|---|---|
| C1 | Arreglado. `aud3-varios` «S-b» y `aud3-visitas` «S-b» fallan. En la web ya no existe el botón que tiraba todo: se descarta de una en una y se puede reintentar |
| C2 | Arreglado con el teléfono 2 s adelantado. El caso a −1 s sigue pasando, y es lo correcto |
| I1 | Arreglado: 5,7 ms por lectura, frente a 5,1 normal. Medido con 24 h, no con 72 |
| I2 | Con 40 casas por sumar, abrir la historia pasa de 23 a 29 ms (antes, 1214). Sumar un día baja de 33 a 12 ms; a 300 sistemas serían 3,6 s de cada 30, y 7,2 s antes de las 2 pm. Eso es una cuenta, no una medida |
| I3 | Arreglado: la prueba del apagón ya no da los 180 min falsos |
| I4 | Arreglado: quedan las tres visitas de las dos pestañas |
| I5, I6, I7, I9 | Arreglados: sus pruebas fallan |
| I8 | Arreglado si se manda `cuando`, y la web lo manda. `aud3-varios` «S-f» sigue pasando porque no lo manda; la prueba nueva del repo, que sí, pasa |
| m1, m4, m5, m6 | Arreglados: sus pruebas fallan |
| m2, m3 | `aud3-visitas` «S-d» y «S-e» siguen pasando porque usan la entrada de antes, sin `termine` ni `hecho`. La web ya manda los dos |
| m7 | Arreglado: 404. La prueba pasa siempre porque solo imprime |
| m9 | Arreglado, leído: guarda antes los rechazos |
| m8, m10 | No los miré |

## Parecía sospechoso y está bien

- **Sistema ajeno:** `aud3-permisos` repetida entera, con las rutas nuevas dentro. Nada fuera de 403 o 404.
- **Fotos de placa:** al cliente, 404 en `/fotos/:id`, y no salen en su instalación (leído).
- **Acceso de un solo uso:** se borra al usarlo, vence a las 72 h, uno nuevo anula el anterior, y un técnico no lo saca si el cliente ya puso su clave (leído). El hueco es el de I1.
- **Correo del cliente:** corregirlo no cierra la sesión ni borra la clave. Es lo que dice `docs/api-cambios-11.md:25`; poner a otra persona sí las cierra (leído).
- **Corte de seguridad:** no se ve ningún paso, orden ni número. `REVISADO` sigue nulo, la visita saca lo que toca bornes y la pantalla dice «El corte no está revisado. No abras nada». La API y los contratos no traen pasos, y nadie usa `queAbrir` ni `conTension` de `packages/instalacion`. Leído, más la prueba del repo que lo cubre. Las tablas de `corte.ts` sí viajan dentro del JavaScript de la web: no se ven en pantalla, pero están en el archivo.
- **Migraciones 0020 a 0022:** pasan sobre datos anteriores (`migracion.test.ts` entera, 19 de 19).
- **Cola:** cierre a medias, sesión vencida, cambio de usuario y reintento no pierden nada (leído, más las pruebas de la 3).
- **Alta repetida** con el mismo identificador: no duplica (leído).

## Lo que cuesta lo nuevo

Medido con un solo sistema y un año de tramos (104.000), en ms:

| | Tiempo |
|---|---|
| `/calle` semana, mes, año | 35, 50, 201 |
| `/historia` semana, mes, año | 25, 28, 20 |
| `GET /instalacion` con 0, 1000 y 4900 cambios anotados | 63, 71, 152 |
| Anotar un cambio con 0, 1000 y 4900 ya anotados | 117, 138, 256 |
| 300 cambios de ficha en una petición, en orden y al revés | 571, 598 |

Nada preocupa hoy. La calle de un año es la más cara: 0,2 s en los que un proceso con PGlite no atiende a nadie más.

## Lo que no se probó

- PostgreSQL, un teléfono real y 300 sistemas de verdad.
- Las baterías completas, por encargo.
- Una visita con acompañante en la que los dos marcan «terminé» a horas distintas.
- Las pantallas en el navegador: lo del corte y lo de la calle sale del código y de pruebas, no de capturas.
- El resto de `apps/web/src/datos` (negocio, jornada, validar) solo lo miré por encima, buscando ceros en lugar de huecos.
