import { createRoot } from 'react-dom/client'
import '../estilo.css'
import { ponerTema } from '../ui/tema'
import { App } from './App'
import './links.css'

ponerTema()
// Aquí no hay sol de ninguna planta: de día o de noche, lo que diga el ordenador.
const oscuro = matchMedia('(prefers-color-scheme: dark)'), poner = () => { document.documentElement.toggleAttribute('data-noche', oscuro.matches) }
poner(); oscuro.addEventListener('change', poner)
createRoot(document.getElementById('root')!).render(<App />)
