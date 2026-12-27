# Servidor de respaldo

Un segundo equipo, en otra casa y con otra conexión, guarda copias del servidor principal y atiende él si el principal pasa diez minutos sin responder. Cuando el principal lleva un rato bien, se lo devuelve con todo lo que se hizo mientras tanto. Lo hace `scripts/relevo.ts`, un solo archivo sin dependencias.

## Qué hace

| Principal | El respaldo |
| --- | --- |
| Responde | Trae una copia cada 10 minutos, y el programa cuando cambia |
| 2 minutos sin responder | Enseña la página de «ya volvemos». Si vuelve, se quita sola |
| 10 minutos sin responder | Restaura la última copia y atiende en la misma dirección |
| Vuelve y aguanta 5 minutos seguidos | Le pasa todo lo que se hizo aquí y le devuelve la dirección |

- La cuenta solo corre si el respaldo tiene internet: si el que se quedó sin conexión es él, no hace nada.
- Se pierde, como mucho, lo de los últimos 10 minutos. Los Electsun Link guardan lo que no pudieron mandar y lo entregan a quien atienda.
- Con un servidor recién arrancado, un Link que aún no ha vuelto sale como «Volviendo a conectar» durante 3 minutos, sin mandar al cliente a mirar su wifi. La alerta de «Sin conexión» cuenta sus 10 minutos desde que hay quien lo oiga.
- Quien estaba dentro sigue dentro: no hay que volver a entrar.
- Guarda todas las copias de las últimas 24 horas, una por día de dos semanas y una por semana de dos meses.

## La vuelta

1. Sin parar nada, comprueba que llega al principal, que sabe recibir y que la dirección se deja cambiar. Si no, lo prueba otra vez a los 5 minutos.
2. Deja de atender, saca la copia y se la manda. Aquí empieza el corte: medio minuto con la base de pruebas, y crece con ella.
3. El principal la recibe entera, para la app, guarda lo que tenía en un archivo `electsun-antes-de-restaurar-…` y la restaura. Nadie tiene que volver a entrar.
4. Cuando el principal responde ya con todo, cambia la dirección. Durante un minuto o dos, a quien siga llegando aquí se le enseña la página de «ya volvemos».

- Si algo falla antes del paso 4, sigue atendiendo el respaldo y lo intenta media hora después. A la tercera lo deja para una persona: cada intento es un corte.
- Si el principal se cae dos veces en un día, la segunda vuelta espera media hora bien en vez de 5 minutos.
- Desde que el principal lo tiene todo, el respaldo no atiende ni manda nada más: pisaría lo nuevo.
- Lo que el principal apuntó después de su última copia y antes de caerse no se mezcla: queda en su `electsun-antes-de-restaurar-…`.

A mano, en el respaldo:

| Orden | Para qué |
| --- | --- |
| `node relevo.ts estado` | Ver quién atiende y de cuándo es la última copia |
| `node relevo.ts entrega` | Volver ya, sin esperar los 5 minutos |
| `node relevo.ts entrega --a-mano` | El principal es nuevo o no sabe recibir: saca la copia, dice dónde está y espera a que la restaures allí (`pnpm copia:restaurar <archivo> --encima --con-sesiones`) |
| `node relevo.ts normal` | Volver sin pasar nada: lo que se hizo en el respaldo se queda en él |

**Antes de tener parado el principal más de diez minutos a propósito, para el servicio `electsun-relevo`.** Si no, el respaldo toma el relevo y, al volver, deja la base como la tenga él.

## Montarlo

Hacen falta dos túneles de Cloudflare, uno en cada equipo, los dos con la dirección de la app en su `ingress`. El registro DNS de la app es el único interruptor: apunta a uno o a otro, y nunca atienden los dos. El principal lleva además un segundo nombre fijo, que es el que se mira para saber si vive.

En el principal, una llave SSH que solo entiende cinco palabras, con `restrict,command="…"` en `authorized_keys`:

| Palabra | Contesta |
| --- | --- |
| `commit` | La versión que tiene, entera |
| `copia` | Una copia recién hecha con `scripts/copia.ts` |
| `ajustes` | Su `.env` |
| `programa` | `git bundle create - HEAD` |
| `vuelta` y `vuelta <sha256>` | `scripts/recibe-vuelta.sh`, instalado aparte y de root, con ese mismo argumento o sin ninguno. Se le dice por el entorno dónde está la app (`APP`), de quién es (`USUARIO`), qué Node usa (`NODO`) y su servicio (`SERVICIO`), sea del equipo o de ese usuario |

Sin la última, el respaldo atiende igual pero la vuelta es a mano: ponle `RELEVO_VUELTA_MIN=0`.

En el respaldo: Node 26, pnpm, git, Docker, `cloudflared`, y un usuario con `loginctl enable-linger`. En su carpeta de secretos (0700): `ssh.conf` con un `Host principal`, `cert.pem` de `cloudflared tunnel login`, y `relevo.env`:

```
RELEVO_DIR=/disco/electsun-home
RELEVO_SECRETOS=/home/usuario/.config/electsun-home
RELEVO_NOMBRE=app.ejemplo.net
RELEVO_PRINCIPAL=https://principal.ejemplo.net
RELEVO_TUNEL=<id del túnel del respaldo>
RELEVO_TUNEL_PRINCIPAL=<id del túnel del principal>
```

Se pueden cambiar `RELEVO_AVISO_MIN` (2), `RELEVO_MIN` (10), `RELEVO_VUELTA_MIN` (5; con 0, solo a mano), `RELEVO_COPIA_MIN` (10), `RELEVO_CADA_S` (30), `RELEVO_PUERTO` (8090) y `RELEVO_BD_PUERTO` (5433). El servicio de ejemplo está en `scripts/systemd/electsun-relevo.service`.

`node relevo.ts ensayo` restaura la última copia y comprueba que la app abre con ella, sin atender a nadie. Conviene pasarlo después de montar y cada cierto tiempo: una copia que no se ha probado no es una copia.

## Cuidado

- Las copias y los ajustes son tan delicados como el principal: el disco del respaldo tiene que ir cifrado antes de guardar datos de clientes reales.
- Quien entre en el respaldo puede leerlo todo y, con la palabra `vuelta`, cambiar los datos del principal. Lo que había antes queda guardado allí, donde esa llave no llega.
