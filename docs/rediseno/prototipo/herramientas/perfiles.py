"""Silueta de cada escena: a qué altura empieza lo dibujado (palmeras incluidas) en 48 columnas. La app coloca con ella los textos del cielo."""
from PIL import Image
import numpy as np, os
B = os.path.join(os.path.dirname(__file__), '../../../../packages/escenas/salida')
r = []
for e in ('casa', 'villa', 'edificio', 'comercio', 'fabrica', 'finca'):
    a = np.asarray(Image.open(f'{B}/{e}/alfa.webp').convert('L')) > 60
    h, w = a.shape; c = []
    for i in range(48):
        f = a[:, i * w // 48:(i + 1) * w // 48].sum(1) >= 2
        c.append(round(float(f.argmax()) / h, 3) if f.any() else 1)
    r.append(f"  {e}: [{', '.join(str(x) for x in c)}],")
open(os.path.join(os.path.dirname(__file__), '../src/escena/perfiles.ts'), 'w').write(
    "import type { EscenaId } from '../datos/modelo.ts'\n/** Lo hace `python3 herramientas/perfiles.py`: dónde empieza el dibujo de cada escena, de 0 (arriba) a 1, en 48 columnas. */\nexport const PERFIL: Record<EscenaId, number[]> = {\n" + '\n'.join(r) + "\n}\n"
    "/** Lo más alto que llega el dibujo entre dos fracciones del ancho. */\nexport const copa = (e: EscenaId, a: number, b: number) => { let m = 1; for (let i = Math.max(0, Math.floor(a * 48)); i <= Math.min(47, Math.floor(b * 48)); i++) m = Math.min(m, PERFIL[e][i]!); return m }\n")
