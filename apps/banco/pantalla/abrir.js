// El fallo llega en la dirección, detrás de la almohadilla.
const mirar = () => {
  const fallo = decodeURIComponent(location.hash.slice(1))
  if (!fallo) return
  document.querySelector('main').dataset.mal = ''
  document.querySelector('h1').textContent = 'No se pudo abrir'
  document.querySelector('p').textContent = fallo
}
mirar()
addEventListener('hashchange', mirar)
