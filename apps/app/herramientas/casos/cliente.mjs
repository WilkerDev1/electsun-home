export default (caso, { H }) => {
  for (const t of ['movil', 'portatil']) for (const k of ['1200', '2200']) caso(`energia-${k}-${t}`, t, `/energia?hora=${H[k]}`, { rol: 'cliente' })
}
