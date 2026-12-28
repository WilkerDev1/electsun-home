# La interfaz dentro de la app de Android

El diseño manda en [app-android.md](app-android.md). Aquí, cómo están hechas las pantallas y qué falta por ver en un aparato.

Todo vive en `apps/web/src/nativo/` y `src/movil.css`. En el navegador no hace nada, salvo lo que también mejoraba la web.

| Pieza | Qué lleva |
| --- | --- |
| `puente.ts` | Una función por orden de `window.electsunNativo`. Si falta o falla, se sigue como en el navegador |
| `bordes.ts`, `barras.ts` | Lo que tapa el sistema, en `--arr --aba --izq --der --tec`; de qué color van los iconos de la hora |
| `gesto.ts`, `asoma.ts` | El gesto de atrás con el dedo. Mueve copias: arrepentirse no pierde nada |
| `teclado.ts` | El campo a la vista, «siguiente» y «listo» |
| `tacto.ts` | Toda la vibración |
| `tocar.ts` | Respuesta al dedo; en una lista espera 60 ms, por si solo iba a desplazar |
| `letra.ts` | Reparte la letra grande del teléfono: al 200 %, la menuda queda cerca del 170 % y los titulares casi igual |

## Verla sin teléfono

`pnpm --filter @electsun/web dev` y abrir con `?movil=1`: sale con un binario de mentira (`mentira.ts`), con su barra de la hora, teclado y gesto al arrastrar desde un borde.

```sh
cd apps/web
node herramientas/recorrido-movil.mjs http://127.0.0.1:8150 atras   # bordes-cliente, bordes-tecnico, bordes-admin, teclado, tacto, lapiz
node herramientas/mide-movil.mjs http://127.0.0.1:8150 [dist]       # lo que cuesta cada cosa con la CPU frenada
```

`TAM=800x1280`, `LETRA=1.3`, `CAPTURAS=carpeta`.

## Solo se puede comprobar en el emulador o en un teléfono

- **Teclado.** Desde la versión 139 el WebView también se encoge con él, y por eso el binario no le pasa sus medidas: solo las sabe la página (`--tec`). Mirar con Gboard y con el de Samsung, con la barra de sugerencias y con un WebView al día (el del emulador es el 133). Su color lo pone el teléfono, no la app.
- **Gesto de atrás.** Desde los dos bordes, a medias y soltado rápido; en el inicio, que salga la animación de Android; con los tres botones.
- **Vibración.** Que se note poca: menú, hojas, recorrer las barras de Energía. Con la vibración del sistema apagada, ninguna.
- **Iconos de la hora.** De día y de noche, al bajar en el inicio, con la cámara y con una foto abiertas.
- **Arranque.** El logotipo, quieto y en el mismo sitio desde la ventana de Android hasta la primera pantalla. Con el teléfono y la app en temas distintos, sin destello. Si cambias el tamaño del de `index.html`, cambia el de `apps/movil/icono/genera.ts`.
- **Letra del sistema** al 130 % y al 200 %: aquí se imitó.
- **S Pen.** Firmar con la mano apoyada, el botón para borrar, y que la presión se vea.
- **Final de una lista.** El estirón de Android 12 lo pone el WebView: que no lo quite el binario.
- **120 Hz.** Con el panel de cuadros de Android, en el teléfono más modesto que haya: inicio del cliente, lista de Sistemas, el gesto y una hoja.
- **Plegable.** Abrir y cerrar con una hoja y con una visita a medias.
- **Cámara.** Que enfoque de cerca una etiqueta y una placa, la linterna, y que el punto verde se apague al bloquear y al salir.
- **QR con poca luz.** El de un Link, pequeño, en un cuarto de máquinas: a qué distancia lee.
- **Barras sin señal.** La serie de un equipo, en un teléfono recién instalado y en modo avión.
- **Enlaces.** Desde WhatsApp y el correo, contra el servidor de verdad: que abran la app sin preguntar y que «recientes» no los repita.

## Al juntarlo con el binario

- «Listo» lo dice solo `yaSirve` (`nativo/listo.ts`), desde la entrada o la app con sus datos ya pintada; nunca con la espera o el fallo delante.
- `secreto` lo usa la sesión (`fuentes/real/disco.ts`). `actualiza` está en el puente, sin pantalla todavía.

## Cosas grandes que quedan fuera

- Los selectores de fecha y las listas desplegables son los del WebView, no los de la app.
- En tableta, de 720 a 1119 px, Agenda y las listas de la oficina van en una columna centrada: cabría la ficha al lado.
