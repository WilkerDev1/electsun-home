# Servidor de respaldo

Un segundo equipo, en otra casa y con otra conexión, guarda copias del servidor principal y atiende él si el principal pasa media hora sin responder. Lo hace `scripts/relevo.ts`, un solo archivo sin dependencias.

## Qué hace

| Principal | El respaldo |
| --- | --- |
| Responde | Trae una copia cada 10 minutos, y el programa cuando cambia |
| 2 minutos sin responder | Enseña la página de «ya volvemos». Si vuelve, se quita sola |
| 30 minutos sin responder | Restaura la última copia y atiende en la misma dirección |

- La cuenta solo corre si el respaldo tiene internet: si el que se quedó sin conexión es él, no hace nada.
- Se pierde, como mucho, lo de los últimos 10 minutos. Los Electsun Link guardan lo que no pudieron mandar y lo entregan a quien atienda.
- Quien estaba dentro sigue dentro: no hay que volver a entrar.
- **La vuelta no es sola.** Cuando el principal reviva, el respaldo ya tiene visitas, cobros y lecturas que él no tiene: devolverle el nombre sin pasárselos los perdería.
- Guarda todas las copias de las últimas 24 horas, una por día de dos semanas y una por semana de dos meses.

## Volver al principal

1. En el respaldo: `node relevo.ts entrega`. Deja de atender, saca la copia y dice dónde está.
2. Llevarla al principal, parar allí la app y restaurarla: `pnpm copia:restaurar <archivo> --encima --con-sesiones`. Arrancar la app.
3. Pulsar Intro en el respaldo. El nombre vuelve al principal.

Si no se hizo nada que importe durante el relevo, basta con `node relevo.ts normal`.

## Montarlo

Hacen falta dos túneles de Cloudflare, uno en cada equipo, los dos con la dirección de la app en su `ingress`. El registro DNS de la app es el único interruptor: apunta a uno o a otro, y nunca atienden los dos. El principal lleva además un segundo nombre fijo, que es el que se mira para saber si vive.

En el principal, una llave SSH que solo entiende cuatro palabras, con `restrict,command="…"` en `authorized_keys`:

| Palabra | Contesta |
| --- | --- |
| `commit` | La versión que tiene, entera |
| `copia` | Una copia recién hecha con `scripts/copia.ts` |
| `ajustes` | Su `.env` |
| `programa` | `git bundle create - HEAD` |

En el respaldo: Node 26, pnpm, git, Docker, `cloudflared`, y un usuario con `loginctl enable-linger`. En su carpeta de secretos (0700): `ssh.conf` con un `Host principal`, `cert.pem` de `cloudflared tunnel login`, y `relevo.env`:

```
RELEVO_DIR=/disco/electsun-home
RELEVO_SECRETOS=/home/usuario/.config/electsun-home
RELEVO_NOMBRE=app.ejemplo.net
RELEVO_PRINCIPAL=https://principal.ejemplo.net
RELEVO_TUNEL=<id del túnel del respaldo>
RELEVO_TUNEL_PRINCIPAL=<id del túnel del principal>
```

Se pueden cambiar `RELEVO_AVISO_MIN` (2), `RELEVO_MIN` (30), `RELEVO_COPIA_MIN` (10), `RELEVO_CADA_S` (30), `RELEVO_PUERTO` (8090) y `RELEVO_BD_PUERTO` (5433). El servicio de ejemplo está en `scripts/systemd/electsun-relevo.service`.

`node relevo.ts ensayo` restaura la última copia y comprueba que la app abre con ella, sin atender a nadie. Conviene pasarlo después de montar y cada cierto tiempo: una copia que no se ha probado no es una copia.

## Cuidado

- Las copias y los ajustes son tan delicados como el principal: el disco del respaldo tiene que ir cifrado antes de guardar datos de clientes reales.
- Quien tenga la llave del respaldo puede leerlo todo, aunque no cambiar nada en el principal.
