import './nativo/ensayo.ts'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { color, curvas, tipografia } from '../tokens'
import { App } from './App'
import { escuchaEnlaces } from './entrada/llegada.ts'
import { Puerta } from './entrada/Puerta'
import { prepararSinRed } from './entrada/sinRed'
import { arrancaApp } from './nativo/app.ts'
import { escuchaErrores } from './ui/errores.ts'
import { visteAlAbrir } from './ui/tema.ts'
import './estilos.css'
import './sistema.css'
import './panel.css'
import './admin.css'
import './visita.css'
import './remates.css'
import './gestos.css'
import './bateria.css'
import './camara.css'
import './casos.css'
import './cliente.css'
import './secciones.css'
import './clientes.css'
import './inicio.css'
import './papeles.css'
import './agenda.css'
import './plantas.css'
import './alta.css'
import './cuentas.css'
import './campo.css'
import './instalacion/instalacion.css'
import './repaso.css'
import './periodos.css'
import './historial.css'
import './alerta.css'
import './avisos.css'
import './movil.css'

/** tokens.ts manda: de aquí salen las variables CSS de los dos temas, las curvas y los estilos de texto. */
const vars = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `--${k}:${v}`).join(';')
const guion = (s: string) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
const hoja = document.createElement('style')
hoja.textContent = `:root,[data-tema=dia]{${vars(color.dia)};color-scheme:light}[data-tema=noche]{${vars(color.noche)};color-scheme:dark}:root{${vars(curvas)}}`
  + Object.entries(tipografia).map(([k, t]) => `.${guion(k)}{font:${t.peso} ${t.tamano}px/${t.linea}px 'Electsun ${t.familia === 'Cifra' ? 'Cifra' : 'Sans'}',system-ui,sans-serif;letter-spacing:${t.tracking}px}`).join('')
document.head.prepend(hoja)
escuchaErrores()
arrancaApp()
visteAlAbrir()
// En la app, primero el enlace con el que se abrió (si lo hay): cuenta como la dirección de la página.
void escuchaEnlaces().finally(() => createRoot(document.getElementById('raiz')!).render(<StrictMode><Puerta><App /></Puerta></StrictMode>))
prepararSinRed()
