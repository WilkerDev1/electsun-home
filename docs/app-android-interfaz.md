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

- **Teclado.** El binario deja pasar sus medidas al WebView, y desde la versión 139 el WebView también se encoge con él. Si algo sube el doble, hay que consumirlas en `miraBordes`. Mirar con Gboard y con el de Samsung, y con la barra de sugerencias.
- **Gesto de atrás.** Desde los dos bordes, a medias y soltado rápido; en el inicio, que salga la animación de Android; con los tres botones.
- **Vibración.** Que se note poca: menú, hojas, recorrer las barras de Energía. Con la vibración del sistema apagada, ninguna.
- **Iconos de la hora.** De día y de noche, al bajar en el inicio, con la cámara y con una foto abiertas.
- **Arranque.** Sin destello entre la pantalla de arranque y la primera, de día y de noche.
- **Letra del sistema** al 130 % y al 200 %: aquí se imitó.
- **S Pen.** Firmar con la mano apoyada, el botón para borrar, y que la presión se vea.
- **Final de una lista.** El estirón de Android 12 lo pone el WebView: que no lo quite el binario.
- **120 Hz.** Con el panel de cuadros de Android, en el teléfono más modesto que haya: inicio del cliente, lista de Sistemas, el gesto y una hoja.
- **Plegable.** Abrir y cerrar con una hoja y con una visita a medias.

## Al juntarlo con el binario

- «Listo» lo dicen dos: `entrada/sinRed.ts` en cuanto hay algo pintado y `yaSeVe` (`nativo/app.ts`) cuando se ve una pantalla de verdad y ninguna se rompió. Conviene dejar solo el segundo; el primero da por bueno un paquete que solo llegó a la espera.
- `secreto` y `actualiza` están en el puente, sin pantalla todavía.

## Cosas grandes que quedan fuera

- Los selectores de fecha y las listas desplegables son los del WebView, no los de la app.
- En tableta, de 720 a 1119 px, Agenda y las listas de la oficina van en una columna centrada: cabría la ficha al lado.
