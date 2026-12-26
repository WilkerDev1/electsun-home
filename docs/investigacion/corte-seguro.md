# Cortar antes de tocar bornes

Lo que la app exige en una visita antes de dejar marcar algo que toca bornes, conectores, fusibles o batería. Consultado el 26-dic-2026.

**Falta que lo revise un técnico de Electsun.** Hasta entonces es una propuesta con fuentes, no un procedimiento de la empresa.

## Qué dicen las fuentes

| Qué | Dónde |
|---|---|
| Orden para apagar: breaker de la red, breaker de la carga, el de los paneles, el de la batería, y esperar a que se apague la pantalla. Nunca desconectar batería, paneles ni corriente alterna con carga | [Luxpower LXP-LB-US 12K, manual 2025.10.11](https://luxpowertek.com/wp-content/uploads/2025/10/LXP-LB-US-12K说明书-2025.10.11.pdf), 4.4.2 |
| Orden para encender: batería, paneles, carga y, al final, la red | El mismo, 4.4.1 |
| Más de 5 minutos con todo apagado antes de desarmar | El mismo, 5.4 |
| Cortar por separado alterna y continua, y esperar 5 minutos antes de trabajar | [Deye SUN-7.6-12K-SG02LP1, manual 2025-08-12](https://www.deyeinverter.com/deyeinverter/2025/08/12/[b]manual_sun-7.6-12k-sg02lp1-eu-am3-p_20250812_en.pdf), página 3 |
| **Esperar 15 minutos** antes de trabajar dentro, y comprobar con voltímetro que todos los bornes están a 0 V | [WeCo XTS-8K/10K/12K, manual para Latinoamérica 2026-07-10](https://wecobatteries.com/wp-content/uploads/weco-docs/4323/5a2ee239f396f9fd66436a4b19884560.pdf), 1.6, 1.7 y 6.1 |
| **La etiqueta del mismo XTS-8K dice otra cosa:** 300 segundos, y que no hace falta desconectar las baterías | Etiqueta del equipo, vista el 26-dic-2026 |
| Orden de WeCo para apagar: primero la orden desde la app, después la red, los paneles y la batería. Sin esa orden, al quitar la red se queda dando corriente a la casa | El mismo, 6.2 |
| Orden de WeCo para encender: batería, red, paneles | El mismo, 6.3 |
| Comprobar con un instrumento que no hay tensión **en las partes que se van a tocar** | [OSHA 1910.333(b)(2)(iv)(B)](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.333) |
| Por encima de 600 V, comprobar el instrumento justo antes y justo después | La misma norma |

**Ni la espera ni el orden son iguales en todas las marcas**: son datos de cada modelo. La norma de OSHA es de Estados Unidos: vale como buena práctica, no como la ley dominicana.

## Qué significa para la app

- **Cero amperios no es cero voltios.** Con un breaker abierto la corriente es cero siempre, haya tensión o no. Lo que abre el candado es la **tensión**, medida en el sitio que se va a tocar.
- **Cada sitio, su medida.** El cero de la salida no dice nada de la batería.
- **Hay partes que nunca se apagan:** los cables de los paneles hasta el seccionador mientras haya luz, la batería hasta su breaker y la calle hasta el suyo. Nunca se dice «todo cortado»: se enseña qué sigue vivo.
- **La corriente se mide para una sola cosa:** antes de separar un conector de paneles o abrir un portafusibles, que no se hace con carga.
- **El instrumento se prueba** en algo vivo antes de medir y otra vez después.
- **La espera y el orden** son datos del equipo, con su fuente: 5 minutos en esos Luxpower y Deye, 15 en el WeCo XTS. Si no se sabe, se pide leerla en la etiqueta, no se inventa. **Si la etiqueta y el manual no coinciden, vale la espera más larga y el corte más completo**: en el XTS, 15 minutos y batería abierta.
- Si la visita se pausa o se cierra con el corte hecho, al volver se mide otra vez.

## Para el técnico que lo revise

1. ¿Es este el orden que usan, en híbridos, de solo red y aislados?
2. ¿Qué lectura dan por cero en el multímetro? El diseño usa hasta 1 V y 0,1 A.
3. ¿Los bornes de la batería se reaprietan con la batería puesta? ¿Con qué herramienta?
4. ¿Qué hacen si un breaker no admite candado?
5. En el WeCo XTS, la etiqueta pide 5 minutos sin tocar la batería y el manual 15 con la batería abierta. ¿Qué hacen ustedes?
6. Con un bypass para dar luz de la calle a la casa, ¿qué abren para que la calle no llegue a la salida del inversor?
7. ¿Dónde se prueba el multímetro en continua? ¿Y en alterna, en un aislado con todo abierto?
8. En los aislados, el diseño abre también el breaker del generador, porque puede arrancar solo. ¿De acuerdo?
9. En los de solo red, para tocar el tablero se abre también la calle y la casa se queda sin luz. ¿Es así?
10. En el WeCo XTS, ¿dónde va el breaker de la salida? Su manual no lo dice.
