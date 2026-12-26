/** Los seis edificios en el inicio, de día y de noche, en el teléfono y en escritorio. */
export default (caso, { H }) => {
  for (const x of ['casa', 'villa', 'edificio', 'comercio', 'fabrica', 'finca']) for (const t of ['movil', 'corto', 'portatil']) for (const k of ['1200', '1820', '2200'])
    caso(`e-${x}-${k}-${t}`, t, `/inicio?hora=${H[k]}&escena=${x}`)
}
