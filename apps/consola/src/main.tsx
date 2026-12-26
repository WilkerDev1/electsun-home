import { createRoot } from 'react-dom/client'
import { Consola } from './Consola'
import './estilo.css'
import { ponerTema } from './ui/tema'

ponerTema()
// Quien usa la letra muy grande: en el esquema crece hasta donde cabe, y las fichas, que se deslizan, crecen lo pedido.
const raiz = document.documentElement, pedida = (parseFloat(getComputedStyle(raiz).fontSize) || 16) / 16, TOPE = 1.35
if (pedida > TOPE) { raiz.style.fontSize = `${TOPE * 16}px`; raiz.style.setProperty('--letra', (pedida / TOPE).toFixed(3)) }
createRoot(document.getElementById('root')!).render(<Consola />)
