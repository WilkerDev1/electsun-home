# API, entrega 11c: sumar los días sin preguntar por cada lectura

Sin migración ni cambios de contrato.

Cada lectura que se guarda marca su día para volver a sumarlo. Antes, marcarlo costaba una consulta, para saber el huso del sistema. Ahora solo se anota la hora, y de qué día es se mira al sumar, una vez por sistema.

Medido en PostgreSQL, con la máquina ocupada en otras cosas:

| | Antes | Ahora |
|---|---|---|
| Importar 26 días de tramos de 5 min | 7.642 consultas | 155 |
| Una lectura de la cola de un Link que vuelve | 10 consultas | 9 |

**La cola de un Link no se acelera casi nada.** Entra lectura a lectura, cada una confirmada cuando ya está guardada, y ese es casi todo su coste: unos 4 ms por lectura. Tres días de corte a una lectura cada 5 s son unas 52.000, entre tres y cuatro minutos. Bajarlo de verdad pide que el Link mande varias en un mensaje: es un cambio del protocolo.

De paso, dos fallos de la misma pieza:

- Lo que llegaba de un día mientras ese día se estaba sumando podía quedarse fuera de su total hasta la siguiente lectura de ese día.
- Un sistema borrado con días por sumar hacía fallar la suma de todos los demás.

Las pruebas (`historia-consultas.test.ts`) cuentan consultas, no tiempo. `ayuda.ts` trae `consultas(e, hacer)` para otras.
