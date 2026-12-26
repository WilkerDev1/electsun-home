"""Inversor híbrido de pared e inversor de red. Medidas dentro de lo que instala la empresa (catálogo: 386-450 x 606-846 x 225-280 mm los
híbridos de 6-12 kW; 525-640 x 470-530 x 146-270 mm los de red apaisados)."""
import math

import kit
from taller import *  # noqa: F403
import taller as TA


def cable_corto(t, p, mat, r, largo=.10, dx=0.0, dy=0.0):
    """Cable que sale de un conector hacia abajo y se pierde: solo se usa donde ayuda a reconocer la conexión."""
    x, y, z = p
    t.cable(mat, [(x, y, z), (x, y, z - largo * .4), (x + dx, y + dy, z - largo)], r, codo=.03)


def hibrido():
    W, H, D = .420, .700, .238
    t = Foto("hibrido")
    F = FRENTE
    # Soporte de pared y cuerpo trasero con ventiladores.
    A = T(0, -.0002, 0) @ Matrix.Rotation(math.pi, 4, "Z") @ F        # mirando a la pared
    for z in (.215, -.015):
        t.placa("gris_claro", .320, .046, .0060, .004, A @ T(0, z, -.0060), canto=.0010)
        for x in (-.130, -.078, -.026, .026, .078, .130):
            t.placa("hueco", .026, .0085, .0002, .0042, A @ T(x, z, .00001), canto=.0001, seg=1)
    for x in (-.146, .146):
        t.placa("gris_claro", .028, .186, .0050, .002, A @ T(x, .100, -.0060), canto=.0008)
    for i in range(25):                                                # nervios del dorso
        t.placa("grafito", .0046, .150, .0050, .0022, A @ T(-.156 + .013 * i, -.180, -.0078), canto=.0012, seg=2, n=4)
    for x in (-.158, .158):
        for z in (.300, -.070, -.275):
            torx(t, A @ Vector((x, z, -.0078)), (0, 1, 0), .0044)
    t.placa("grafito", W - .036, H - .085, .092, .014, F @ T(0, .012, .008), canto=.003)
    xl = (W - .036) / 2
    for z in (.205, .098, -.009):
        X = T(xl + .0004, -.054, z) @ hacia((1, 0, 0))
        ventilador(t, X, .0335)
        for a in range(4):
            q = X @ Matrix.Rotation(math.pi / 4 + a * math.pi / 2, 4, "Z") @ Vector((.044, 0, 0))
            torx(t, q, (1, 0, 0), .0028)
    for z in (.27, -.095, -.24):
        torx(t, (xl, -.030, z), (1, 0, 0), .0036)
    # Aletas superiores: asoman por encima del cuerpo trasero.
    for i in range(41):
        t.caja("disipador", (-.165 + .33 * i / 40, -.054, .012 + (H - .085) / 2 + .008), (.0022, .080, .018), .0006, 1)
    # Bastidor pintado, con placa de datos, seccionador y pulsador en el costado.
    z0, z1 = .100, .190
    t.placa("gris_claro", W - .010, H - .010, z1 - z0, .038, F @ T(0, 0, z0), canto=.0012)
    xs = (W - .010) / 2
    lado = lambda y, z: T(xs + .0003, -y, z) @ hacia((1, 0, 0))
    R90 = Matrix.Rotation(math.radians(90), 4, "Z")
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .058, .084, T(xs + .0006, -.146, .150) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ F)
    mando(t, T(xs + .0003, -.146, -.050) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ F, .0185)
    X = T(xs + .0003, -.146, -.142) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ F
    t.torno("plastico", [(.0165, 0), (.0170, .0008), (.0170, .006), (.0155, .0075), (.0118, .0076)], X, 48)
    t.torno("rojo", [(.0112, .0060), (.0112, .0120), (.0100, .0135), (.0001, .0138)], X, 40)
    for z in (.270, .045, -.205, -.292):
        torx(t, (xs, -.120, z), (1, 0, 0), .0040)
    # Junta oscura y las dos tapas: blanca arriba, grafito abajo. Entre las dos, la línea de estado.
    t.placa("hueco", W - .016, H - .016, .010, .036, F @ T(0, 0, z1 - .001), canto=.0004)
    zf, corte, hue = .196, -.128, .0080
    alto_s, alto_i = H/2 - corte - hue/2, corte - hue/2 + H/2
    cs, ci = (H/2 + corte + hue/2) / 2, (corte - hue/2 - H/2) / 2
    pr = D - zf
    t.tapa("blanco", W, alto_s, pr, (.046, .046, .0100, .0100), F @ T(0, cs, zf), canto=.0135, seg=10, n=16, curva=1.25)
    t.tapa("grafito", W, alto_i, pr, (.0100, .0100, .046, .046), F @ T(0, ci, zf), canto=.0135, seg=10, n=16, curva=1.25)
    luz = emisor("F_luz", "luz", 4.0, apagado=(.30, .32, .34), rug=.35)
    t.placa("hueco", W - .020, hue + .004, .0260, .001, F @ T(0, corte, zf), canto=.0004)
    t.placa(luz, W - .050, .0046, .0330, .0020, F @ T(0, corte, zf), canto=.0012)
    # Pantalla táctil a color bajo vidrio negro.
    V = F @ T(0, cs + .012, D)
    t.placa("hueco", .1828, .1448, .0002, .0142, V, canto=.0001, seg=1)
    t.placa("vidrio_negro", .1800, .1420, .0026, .0130, V, canto=.0016, seg=5, n=14)
    t.calco(emisor("F_pantalla", "pantalla", 1.0, apagado=(.0050, .0065, .0100), rug=.06, foto="pantalla-hibrido.png", barniz=1), .1360, .0963, V @ T(0, .0130, .0028), r=.004)
    for i in range(5):
        x = -.052 + .026 * i
        t.torno("serigrafia", [(.0042, 0), (.0042, .0001), (.0035, .0001), (.0035, 0)], V @ T(x, -.0530, .0026), 32)
    for x in (-.0075, 0, .0075):
        t.torno(luz, [(.0013, 0), (.0013, .0002), (.0001, .0002)], V @ T(x, .0660, .0026), 20)
    # Tapa de conexiones: tornillos embutidos y aviso.
    for sx in (-1, 1):
        for z in (corte - .040, -H/2 + .040):
            t.torno("hueco", [(.0068, 0), (.0068, .0003), (.0001, .0003)], T(sx * (W/2 - .030), -D, z) @ F, 28)
            torx(t, (sx * (W/2 - .030), -D - .0002, z), (0, -1, 0), .0052)
    t.calco(calcomania("F_aviso", "aviso.png", .35), .096, .048, F @ T(0, ci - .006, D + .0003))
    # Conexiones por debajo: batería, paneles, calle, casa y generador, y antena.
    zb, y = -H/2 + .005, -.146
    t.caja("plastico", (0, y, zb - .001), (W - .070, .066, .008), .002)
    zc = zb - .005
    b = [conector_bateria(t, (x, y, zc), m) for x, m in ((-.150, "naranja"), (-.106, "plastico"))]
    pv = [mc4(t, (x, y + dy, zc), (0, 0, -1)) for x in (-.064, -.038) for dy in (-.014, .014)]
    pr1 = [prensa(t, (x, y, zc), (0, 0, -1), 1.35, "plastico") for x in (.006, .052, .098)]
    t.placa("plastico", .030, .024, .062, .006, T(.146, y, zc) @ ABAJO, canto=.004)
    t.torno("plastico", [(.0050, .062), (.0050, .070), (.0044, .074), (.0040, .118), (.0030, .121), (.0001, .1215)], T(.146, y, zc) @ ABAJO, 24)
    t.fin()
    return dict(nombre="Inversor híbrido", apoyo="pared", medidas=[420, 700, 238], muro=.0004,
                catalogo=dict(type="inverter", category=["Inversor híbrido monofásico", "Inversor híbrido de fase dividida 120/240 V", "Inversor híbrido trifásico", "Inversor híbrido con almacenamiento", "Híbrido ECO, fase dividida 120/240V", "Inversor híbrido on/off-grid de fase dividida"]),
                anclas=dict(pantalla=(0, -D - .003, cs + .025), luz=(0, -D, corte), bateria=(b[0] + b[1]) / 2, paneles=(pv[0] + pv[3]) / 2, calle=pr1[0], casa=pr1[1], generador=pr1[2], antena=(.146, y, zc - .10), seccionador=(xs + .03, -.146, -.05), ventilacion=(xl, -.054, .098)))


def red():
    W, H, D = .560, .450, .192
    t = Foto("red")
    F = FRENTE
    t.caja("zinc", (0, -.003, .04), (.32, .006, .20), .001)
    # Disipador de fundición: aletas verticales por detrás y nervios en los costados y arriba.
    for i in range(61):
        x = -.245 + .49 * i / 60
        t.caja("disipador", (x, -.040, .002), (.0022, .064, H - .030), .0007, 1)
    for sx in (-1, 1):
        for i in range(7):
            t.caja("disipador", (sx * (W/2 - .024), -.014 - .0092 * i, 0), (.036, .0026, H - .070), .0009, 2)
    aro = lambda e, r0=.060: kit.poligono_redondeado(W - 2*e, H - 2*e, max(r0 - e, .004), 14)
    per = [(.034, .070), (.014, .0715), (.012, .073), (.0115, .082), (.0105, .0835), (.0060, .084), (.0048, .0855), (.0060, .124), (.0052, .126), (.0052, .1285)]
    t.loft("gris_claro", [[(x, y, z) for x, y in aro(e)] for e, z in per], F)
    t.loft("hueco", [[(x, y, z) for x, y in aro(.0085)] for z in (.128, .1325)], F)
    # Tapa blanca de una pieza, con canto generoso y frente apenas abombado.
    R, z1, b = .022, D - .005, .005
    per = [(.0045, .1315), (.0012, .1315), (.0002, .1322), (0, .1335), (.0008, .1500)]
    per += [(.0008 + R * 1.3 * (1 - math.cos(a)), z1 - R + R * math.sin(a)) for a in [math.pi / 2 * i / 12 for i in range(1, 13)]]
    an = [[(x, y, z) for x, y in aro(e)] for e, z in per]
    e0 = per[-1][0]
    for k in range(1, 17):
        f = 1 - k / 16 * .985
        an.append([(x * f, y * f, z1 + TA.Q._abombar(x * f, y * f, W/2 - e0, H/2 - e0, b)) for x, y in aro(e0)])
    t.loft("blanco", an, F)
    zs = lambda x, y: z1 + TA.Q._abombar(x, y, W/2 - e0, H/2 - e0, b)
    # Seis tornillos imperdibles en su avellanado.
    for x in (-.222, 0, .222):
        for y in (-.165, .165):
            z = zs(x, y)
            t.torno("gris_claro", [(.0165, -.002), (.0165, .0003), (.0155, .0008), (.0112, .0008), (.0105, .0002), (.0105, -.002)], F @ T(x, y, z), 48)
            t.torno("hueco", [(.0104, .0001), (.0001, .0001)], F @ T(x, y, z), 32)
            torx(t, F @ Vector((x, y, z + .0002)), (0, -1, 0), .0074)
    # Visor en píldora con aro de estado y tres testigos con su símbolo.
    V = F @ T(0, .008, D)
    luz = emisor("F_luz", "luz", 4.0, apagado=(.30, .32, .34), rug=.35)
    TA.Q.pildora(t, .150, .060, V @ T(0, 0, -.0004), .0024, aro=luz, mat="vidrio_negro")
    for x in (-.040, 0, .040):
        t.torno(luz, [(.0028, 0), (.0028, .0003), (.0020, .0005), (.0001, .0005)], V @ T(x, .0085, .0020), 28)
    sg = "tinta_clara"
    for dy in (-.0016, .0016):                                         # corriente continua, corriente alterna y comunicación
        t.caja(sg, (-.040, -.0100 + dy, .0021), (.0090, .0008, .0001), 0, 1, V)
    for i in range(12):
        a, b_ = i / 12, (i + 1) / 12
        x, w = (a + b_) / 2, .0010
        t.caja(sg, (-.005 + .010 * x, -.0100 + .0026 * math.sin(2 * math.pi * x), .0021), (w, .0011, .0001), 0, 1, V)
    for i, r in enumerate((.0018, .0036, .0054)):
        for k in range(9):
            a = math.radians(45 + 90 * k / 8)
            t.caja(sg, (0, r, 0), (r * .22, .0008, .0001), 0, 1, V @ T(.040, -.0130, .0021) @ Matrix.Rotation(a - math.pi / 2, 4, "Z"))
    # Costado: placa de datos y tierra.
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .036, .052, T(W/2 - .0046, -.1045, .070) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ F)
    for z in (.150, -.020, -.150):
        torx(t, (W/2 - .0055, -.1045, z), (1, 0, 0), .0044)
    # Caja de conexiones: ocho MC4, seccionador, comunicación y salida de alterna.
    zb, y = -H/2, -.098
    t.placa("plastico", .480, .074, .030, .010, T(0, y, zb + .012) @ ABAJO, canto=.003)
    zc = zb - .018
    pv = [mc4(t, (x, y + dy, zc), (0, 0, -1)) for x in (-.118, -.088, -.050, -.020) for dy in (-.016, .016)]
    mando(t, T(-.185, y - .037 - .0002, zb - .003) @ F, .0120, placa=False)
    t.placa("plastico", .034, .028, .070, .008, T(.052, y, zc) @ ABAJO, canto=.005)
    t.torno("plastico", [(.0135, 0), (.0135, .010), (.0120, .011), (.0120, .024), (.0085, .027)], T(.108, y, zc) @ ABAJO, 40)
    ca = prensa(t, (.176, y, zc), (0, 0, -1), 2.0, "plastico")
    t.fin()
    return dict(nombre="Inversor de red", apoyo="pared", medidas=[560, 450, 192], muro=.0004,
                catalogo=dict(type="inverter", category=["Inversor de conexión a red monofásico", "Inversor de conexión a red trifásico", "Inversor de conexión a red comercial e industrial"]),
                anclas=dict(luz=(0, -D - .003, .016), pantalla=(0, -D - .003, .008), paneles=(pv[2] + pv[5]) / 2, calle=ca, casa=ca, antena=(.052, y, zc - .07), seccionador=(-.185, y - .06, zb), disipador=(W/2 - .006, -.04, .10)))


PIEZAS = {"inversor-hibrido": hibrido, "inversor-red": red}
