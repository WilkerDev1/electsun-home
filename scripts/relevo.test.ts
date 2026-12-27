import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { abre, decidir, horaDe, paraSystemd, paso, quedan, Relevo, UMBRALES, type Estado, type Fase, type Salud } from './relevo.ts'

const MIN = 60_000, T0 = Date.parse('2026-12-27T12:00:00Z')
/** Mira cada medio minuto lo que se le diga. */
function pasar(e: Estado, minutos: number, salud: Salud | ((m: number) => Salud)): Estado[] {
  const todo: Estado[] = []
  for (let i = 1; i <= minutos * 2; i++) { e = decidir(e, typeof salud === 'string' ? salud : salud(i / 2), e.visto + MIN / 2); todo.push(e) }
  return todo
}
const nuevo = (): Estado => ({ fase: 'normal', caidoMs: 0, visto: T0 })

describe('cuándo toma el relevo', () => {
  it('a los dos minutos, la página; a los diez, y no antes, atiende', () => {
    const f = pasar(nuevo(), 11, 'mal').map((x) => x.fase)
    expect([f.indexOf('espera') / 2 + 0.5, f.indexOf('relevo') / 2 + 0.5]).toEqual([2, 10])
  })
  it('si vuelve antes, no ha pasado nada, y la cuenta empieza de cero', () => {
    const e = pasar(nuevo(), 9, 'mal').at(-1)!
    expect(e.fase).toBe('espera')
    const vuelto = decidir(e, 'bien', e.visto + MIN / 2)
    expect(vuelto).toMatchObject({ fase: 'normal', caidoMs: 0 })
    expect(pasar(vuelto, 9, 'mal').some((x) => x.fase === 'relevo')).toBe(false)
  })
  it('un reinicio o una actualización de un minuto no se nota', () => {
    expect(pasar(nuevo(), 20, (m) => (m % 5 < 1.5 ? 'mal' : 'bien')).every((x) => x.fase === 'normal')).toBe(true)
  })
  it('sin internet aquí no se culpa al otro: ese rato no cuenta', () => {
    expect(pasar(nuevo(), 120, 'aislado').every((x) => x.fase === 'normal' && x.caidoMs === 0)).toBe(true)
    const e = pasar(nuevo(), 7, 'mal').at(-1)!, tras = pasar(e, 60, 'aislado').at(-1)!
    expect(tras).toMatchObject({ fase: 'espera', caidoMs: 7 * MIN })
    expect(pasar(tras, 3, 'mal').at(-1)!.fase).toBe('relevo')
  })
  it('si este equipo estuvo apagado, ese rato tampoco', () => {
    expect(decidir({ fase: 'normal', caidoMs: MIN, visto: T0 }, 'mal', T0 + 8 * 60 * MIN)).toMatchObject({ fase: 'normal', caidoMs: MIN })
  })
})

describe('cuándo se aparta', () => {
  const atiende = (mas: Partial<Estado> = {}): Estado => ({ ...pasar(nuevo(), 10, 'mal').at(-1)!, desde: 'x', copia: 'y', ...mas })
  /** A qué minuto le toca devolverlo, o -1. */
  const vuelve = (e: Estado, minutos: number, salud: Salud | ((m: number) => Salud) = 'bien') => { const i = pasar(e, minutos, salud).findIndex((x) => x.fase === 'normal'); return i < 0 ? -1 : (i + 1) / 2 }
  it('con el principal cinco minutos seguidos bien, y no antes', () => {
    expect(vuelve(atiende(), 60)).toBe(5)
    expect(pasar(atiende(), 4, 'bien').at(-1)).toMatchObject({ fase: 'relevo', desde: 'x', copia: 'y', bienMs: 4 * MIN })
  })
  it('si falla una vez, o si el que se queda sin internet es este, se empieza a contar otra vez', () => {
    expect(vuelve(atiende(), 60, (m) => (m === 4 ? 'mal' : 'bien'))).toBe(9)
    expect(vuelve(atiende(), 60, (m) => (m === 4 ? 'aislado' : 'bien'))).toBe(9)
    expect(vuelve(atiende(), 60, (m) => (m % 4 ? 'bien' : 'mal'))).toBe(-1)
    // Y si este estuvo apagado: lo que no vio no cuenta como bueno.
    const casi = pasar(atiende(), 4, 'bien').at(-1)!, dormido = decidir(casi, 'bien', casi.visto + 60 * MIN)
    expect(dormido).toMatchObject({ fase: 'relevo', bienMs: 0 })
    expect(vuelve(dormido, 60)).toBe(5)
  })
  it('si ya se cayó hoy, o si una vuelta no salió, media hora; y a la tercera, nunca', () => {
    const otra = pasar({ ...nuevo(), vuelta: T0 }, 10, 'mal').at(-1)!
    expect(otra).toMatchObject({ fase: 'relevo', vuelta: T0 })
    expect(vuelve(otra, 60)).toBe(30)
    expect(vuelve(atiende({ vuelta: T0 - 30 * 3_600_000 }), 60)).toBe(5)
    expect(vuelve(atiende({ intentos: 1 }), 60)).toBe(30)
    expect(vuelve(atiende({ intentos: 3 }), 600)).toBe(-1)
  })
  it('con cero, solo a mano', () => { expect(decidir(atiende({ bienMs: 99 * MIN }), 'bien', T0 + 11 * MIN, { ...UMBRALES, vueltaMs: 0 }).fase).toBe('relevo') })
})

describe('la vuelta', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'electsun-relevo-'))
  let vivo = true
  const principal = createServer((_, r) => { r.writeHead(vivo ? 401 : 502, { 'content-type': 'application/json' }); r.end('{}') })
  beforeAll(async () => {
    await new Promise<void>((ok) => principal.listen(0, '127.0.0.1', ok))
    Object.assign(process.env, { RELEVO_SECRETOS: raiz, RELEVO_PRINCIPAL: `http://127.0.0.1:${(principal.address() as AddressInfo).port}`, RELEVO_TUNEL: 'respaldo', RELEVO_TUNEL_PRINCIPAL: 'principal', RELEVO_NOMBRE: 'app.ejemplo.net' })
  })
  afterAll(() => { principal.close(); principal.closeAllConnections(); rmSync(raiz, { recursive: true, force: true }) })

  let n = 0
  beforeEach(() => { vivo = true; process.env.RELEVO_DIR = join(raiz, String(++n)) })
  const YA = { avisoMs: 1, relevoMs: 1, vueltaMs: 1 }
  /** Todo de mentira menos lo que se decide: apunta qué hizo y en qué orden, y falla donde se le diga. */
  class Falso extends Relevo {
    hizo: string[] = []
    falla = new Set<string>()
    #haz(x: string) { this.hizo.push(x); if (this.falla.has(x)) throw new Error(`falla ${x}`) }
    override async pide(que: string, o: { de?: string } = {}) { this.#haz(o.de ? 'le manda la copia' : que); return que === 'vuelta' && !o.de ? 'listo' : '' }
    override async nombreA(t: string) { this.#haz(`nombre a ${t}`) }
    override async sacar() { this.#haz('para y copia'); const f = join(this.casa, 'copia'); writeFileSync(f, 'x'); return f }
    override async parar() {}
    override async abrirPagina() { this.#haz('página') }
    override async cerrarPagina() {}
    override async seguir() { this.#haz('sigue atendiendo') }
    override async atender() { this.#haz('atiende') }
    override async traerCopia() { return '' }
    override async traerPrograma() {}
    override async restaurar() { return 'electsun-2026-12-27_120000.tar.gz' }
  }
  const con = (e: Partial<Estado>) => { const r = new Falso(); r.estado = { fase: 'relevo' as Fase, caidoMs: 0, visto: Date.now() - 1000, desde: 'x', copia: 'y', ...e }; r.guardar(); return r }

  it('primero se asegura, luego para, manda y al final cambia la dirección', async () => {
    const r = con({})
    await paso(r, YA)
    expect(r.hizo).toEqual(['vuelta', 'nombre a respaldo', 'para y copia', 'le manda la copia', 'página', 'nombre a principal'])
    expect(r.estado).toMatchObject({ fase: 'normal', caidoMs: 0, vuelta: expect.any(Number) as number })
    expect(r.estado.entregado ?? r.estado.desde).toBeUndefined()
    expect(new Falso().estado).toEqual(r.estado)
  })
  it('si no puede recibir o la dirección no se deja cambiar, no se corta a nadie ni cuenta como intento', async () => {
    for (const que of ['vuelta', 'nombre a respaldo']) {
      const r = con({}); r.falla.add(que)
      await paso(r, YA)
      expect(r.hizo).not.toContain('para y copia')
      expect(r.estado).toMatchObject({ fase: 'relevo', bienMs: 0 })
      expect(r.estado.intentos).toBeUndefined()
    }
  })
  it('si no la acepta, sigue atendiendo este y la dirección no se mueve', async () => {
    const r = con({}); r.falla.add('le manda la copia')
    await paso(r, YA)
    expect(r.hizo.slice(-2)).toEqual(['le manda la copia', 'sigue atendiendo'])
    expect(r.estado).toMatchObject({ fase: 'relevo', desde: 'x', intentos: 1, bienMs: 0 })
    expect(r.estado.entregado).toBeUndefined()
  })
  it('entregado y sin poder cambiar la dirección: ni vuelve a atender ni manda la copia otra vez, tampoco tras un reinicio', async () => {
    const r = con({}); r.falla.add('nombre a principal')
    await paso(r, YA)
    expect(r.hizo).not.toContain('sigue atendiendo')
    expect(r.estado).toMatchObject({ fase: 'relevo', entregado: true })
    vivo = false
    const otro = new Falso()
    await paso(otro, YA)
    expect(otro.hizo).toEqual(['página', 'nombre a principal'])
    expect(otro.estado.fase).toBe('normal')
  })
  it('si la dirección nunca vino, al volver el principal no se le manda nada; si vino con la página, sí', async () => {
    const nunca = con({ sinNombre: true })
    await paso(nunca, UMBRALES)
    expect(nunca.hizo).toEqual(['para y copia', 'página', 'nombre a principal'])

    vivo = false
    const r = con({ fase: 'espera' }); r.falla.add('nombre a respaldo')
    r.salud = async () => 'mal'
    await paso(r, YA)
    expect(r.estado).toMatchObject({ fase: 'relevo', desde: expect.any(String) as string })
    expect(r.estado.sinNombre).toBeUndefined()
    const s = con({ fase: 'normal' }); s.falla.add('nombre a respaldo')
    s.salud = async () => 'mal'
    await paso(s, YA)
    expect(s.estado).toMatchObject({ fase: 'relevo', sinNombre: true })
  })
  it('una orden a mano y el que mira no van a la vez, y el turno de un muerto no bloquea', async () => {
    const r = con({}), s = new Falso()
    expect(r.tomar()).toBe(true)
    expect(s.tomar()).toBe(false)
    r.soltar()
    expect(s.tomar()).toBe(true)
    s.soltar()
    const otro = spawn(process.execPath, ['-e', `const { DatabaseSync } = require('node:sqlite'); const b = new DatabaseSync(process.argv[1]); b.exec('begin exclusive'); console.log('lo tiene'); setTimeout(() => {}, 20000)`, join(r.casa, 'turno.sqlite')])
    await new Promise((ok) => otro.stdout.once('data', ok))
    expect(r.tomar()).toBe(false)
    const muerto = new Promise((ok) => otro.once('close', ok))
    otro.kill('SIGKILL'); await muerto
    expect(r.tomar()).toBe(true)
    r.soltar()
  })
})

describe('lo que recibe el principal', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'electsun-recibe-')), bin = join(raiz, 'bin'), app = join(raiz, 'app'), copia = Buffer.from('una copia de mentira')
  const pon = (n: string, t: string) => { writeFileSync(join(bin, n), `#!/bin/bash\n${t}\n`); chmodSync(join(bin, n), 0o755) }
  beforeAll(() => {
    mkdirSync(bin); mkdirSync(join(app, 'scripts'), { recursive: true }); writeFileSync(join(app, 'scripts/copia.ts'), '')
    // «show» dice si el servicio existe: en el equipo, en el del usuario o en ninguno.
    pon('systemctl', `case "$*" in *is-active*) exit 1;; --user*show*) [ "$DONDE" = usuario ] && echo loaded || echo not-found;; show*) [ "$DONDE" = equipo ] && echo loaded || echo not-found;; *) echo "$*" >> "${raiz}/hizo";; esac`)
    pon('runuser', 'shift 3; exec "$@"')
    pon('systemd-run', 'while [[ $1 == --* ]]; do [[ $1 == --setenv=* ]] && export "${1#--setenv=}"; shift; done; exec "$@"')
    pon('nodo', `echo "restaura $(cat "$4")" >> "${raiz}/hizo"; [ ! -e "${raiz}/falla" ]`)
  })
  afterAll(() => rmSync(raiz, { recursive: true, force: true }))
  const recibe = (args: string[], falla = false, donde = 'equipo') => {
    rmSync(join(raiz, 'hizo'), { force: true }); rmSync(join(raiz, 'falla'), { force: true })
    if (falla) writeFileSync(join(raiz, 'falla'), '')
    const r = spawnSync('bash', [join(import.meta.dirname, 'recibe-vuelta.sh'), ...args], { input: copia, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, APP: app, USUARIO: userInfo().username, NODO: join(bin, 'nodo'), SITIO: join(raiz, 'sitio'), DONDE: donde } })
    return { codigo: r.status, dijo: r.stdout.trim(), hizo: existsSync(join(raiz, 'hizo')) ? readFileSync(join(raiz, 'hizo'), 'utf8').trim().split('\n') : [], queda: existsSync(join(raiz, 'sitio')) }
  }
  const sha = createHash('sha256').update(copia).digest('hex')
  it('entera: para, restaura y arranca', () => { expect(recibe([sha])).toEqual({ codigo: 0, dijo: '', hizo: ['stop electsun-api', 'restaura una copia de mentira', 'start electsun-api'], queda: false }) })
  it('si no entra, la app arranca igual y lo dice', () => { expect(recibe([sha], true)).toMatchObject({ codigo: 1, hizo: ['stop electsun-api', 'restaura una copia de mentira', 'start electsun-api'], queda: false }) })
  it('cortada, o con otra cosa por huella, no toca nada', () => {
    expect(recibe(['0'.repeat(64)])).toMatchObject({ codigo: 1, hizo: [], queda: false })
    expect(recibe(['pon; reboot'])).toMatchObject({ codigo: 2, hizo: [] })
  })
  it('con la app como servicio de un usuario, para y arranca ese', () => {
    const suyo = `--user -M ${userInfo().username}@`
    expect(recibe([sha], false, 'usuario')).toMatchObject({ codigo: 0, hizo: [`${suyo} stop electsun-api`, 'restaura una copia de mentira', `${suyo} start electsun-api`] })
  })
  it('sin huella solo dice que podría; si no sabe qué parar, no lo dice', () => {
    expect(recibe([])).toMatchObject({ codigo: 0, dijo: 'listo', hizo: [] })
    expect(recibe([], false, 'ninguno')).toMatchObject({ codigo: 1, dijo: '', hizo: [] })
  })
})

describe('qué copias se guardan', () => {
  const nombre = (t: number) => `electsun-${new Date(t).toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '')}.tar.gz`
  it('todas las de un día, una por día de dos semanas y una por semana de dos meses', () => {
    const DIA = 86_400_000, todas = Array.from({ length: 100 * 6 }, (_, i) => nombre(T0 - i * 4 * 3_600_000)), si = [...quedan(todas, new Date(T0))].map((n) => (T0 - Date.parse(horaDe(n)!)) / DIA)
    expect(si.filter((d) => d < 1).length).toBe(6)
    expect(new Set(si.filter((d) => d < 14).map((d) => Math.floor(d))).size).toBe(14)
    expect(si.filter((d) => d >= 14).length).toBeGreaterThanOrEqual(6)
    expect(Math.max(...si)).toBeLessThan(60)
    expect(si.length).toBeLessThan(35)
  })
  it('lo que no es una copia ni se cuenta, y las tres últimas se quedan por viejas que sean', () => {
    const viejas = [400, 300, 200, 100].map((d) => nombre(T0 - d * 86_400_000))
    expect([...quedan([...viejas, 'notas.txt', '.llegando'], new Date(T0))].sort()).toEqual(viejas.slice(1).sort())
  })
})

describe('si el principal responde', () => {
  it('con la base caída no vale, aunque a quien no trae llave le conteste', async () => {
    let base = true
    const s = createServer((q, r) => { const c = q.headers.authorization && !base ? 500 : 401; r.writeHead(c, { 'content-type': 'application/json' }); r.end('{}') })
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok))
    const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}`
    expect(await abre(url)).toBe(true)
    base = false
    expect(await abre(url)).toBe(false)
    s.close(); s.closeAllConnections()
    expect(await abre(url)).toBe(false)
  })
})

it('un ajuste llega a la app tal cual, lleve lo que lleve', () => {
  expect(paraSystemd(`a'b c%d#e`)).toBe(`"a'b c%d#e"`)
  expect(paraSystemd('a"b\\c$d`e')).toBe('"a\\"b\\\\c\\$d\\`e"')
})
