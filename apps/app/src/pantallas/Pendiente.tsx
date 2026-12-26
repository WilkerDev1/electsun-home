import { Pagina, Superficie, Vacio } from '@/ui'
/** Hueco de una pantalla que todavía no está hecha. Quien la haga, sustituye su archivo en app/. */
export const pendiente = (titulo: string) => function Pendiente() {
  return <Pagina titulo={titulo}><Superficie><Vacio icono="reloj" titulo="En preparación" detalle="Esta parte llega pronto." /></Superficie></Pagina>
}
