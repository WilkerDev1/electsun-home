export default (caso, { H }) => {
  for (const t of ['movil', 'portatil']) for (const k of ['1200', '2200']) caso(`visitas-${k}-${t}`, t, `/visitas?hora=${H[k]}`, { rol: 'tecnico' })
}
