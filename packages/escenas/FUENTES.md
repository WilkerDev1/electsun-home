# Recursos externos de las escenas

Todo es CC0 1.0 (dominio público, uso comercial sin obligación de citar). Se bajan con `fuente/recursos.py` a
`~/Proyectos/electsun-home-material/3d/edificios/recursos`, fuera de git. Nada generado con IA.

| Recurso | Origen | Licencia | Uso |
|---|---|---|---|
| Beige Wall 001 | https://polyhaven.com/a/beige_wall_001 | CC0 | Empañete |
| Concrete Wall 008 | https://polyhaven.com/a/concrete_wall_008 | CC0 | Hormigón visto |
| Teak Veneer | https://polyhaven.com/a/teak_veneer | CC0 | Teca y nogal |
| Clean Pebbles | https://polyhaven.com/a/clean_pebbles | CC0 | Franja de grava |
| Grass Ground | https://polyhaven.com/a/grass_ground | CC0 | Suelo bajo el césped |
| Travertine 009 | https://ambientcg.com/a/Travertine009 | CC0 | Veta de la coralina y los pisos |
| Modern Arm Chair 01, Mid Century Lounge Chair, Modern Coffee Table 01 | https://polyhaven.com/models | CC0 | Sala y galería |
| Potted Plant 01 y 02 | https://polyhaven.com/models | CC0 | Sala y galería |
| Anthurium Botany 01, Calathea Orbifolia 01, Fern 02 | https://polyhaven.com/models | CC0 | Jardín |
| Outdoor Table Chair Set 01 | https://polyhaven.com/a/outdoor_table_chair_set_01 | CC0 | Mesas del café, «edificio» |
| Jacaranda Tree (`vegetacion/copa.blend`, aligerado) | https://polyhaven.com/a/jacaranda_tree | CC0 | Flamboyán de «finca» y «comercio», con flor y verde propios |
| Tree Small 02 (`vegetacion/arbolito.blend`, aligerado) | https://polyhaven.com/a/tree_small_02 | CC0 | Árbol de acera, «edificio» |
| Beige Wall 002, Walnut Veneer, Rectangular Paving, Modern Wooden Cabinet, Pachira Aquatica 01, Periwinkle Plant, Shrub 04, Shrub Sorrel 01, Exterior Aircon Unit y el resto de `vegetacion/` | https://polyhaven.com | CC0 | Bajados y sin usar |

Modelo propio, hecho con código: edificios, cubiertas, celosías y calados, palmas reales, platanera, trinitaria, lengua de suegra,
césped, muebles tapizados, mecedoras, hamaca, fruta, vehículos y equipos comerciales. `kit.py` y `equipos.py` son copia de los teasers de Electsun
(`~/render/teaser`), también propios.

El revelado usa la aproximación polinómica de AgX que publica three.js (`AgXToneMapping`, licencia MIT; ajuste de Benjamin Wrensch).

Referencias solo miradas, sin copiar modelos ni texturas:
[casa en La Romana, Domus](https://www.domusweb.it/en/architecture/gallery/2025/08/06/minimal-house-la-romana-dominican-republic.html),
[Flamboyanes 41, e-architect](https://www.e-architect.com/dominicanrepublic/flamboyanes-41-la-romana-province-dominican-republic),
[Casa Rosabaya, Wallpaper](https://www.wallpaper.com/architecture/casa-rosabaya-beachside-home-arkina-dominican-republic).

## Fotos de los equipos

Todo es modelo, material y dibujo propio, hecho con código en `fuente/fotos/`; no lleva texturas ni modelos de terceros. El logotipo del Link sale de `assets/brand`.
El revelado aplica la curva [PBR Neutral de Khronos](https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral), escrita de nuevo a partir de su fórmula pública.

Medidas y rasgos de las variantes, de fichas y catálogos de fabricantes y distribuidores. Solo se miraron: ni las fotos ni los documentos están en el repositorio.

| Variante | Consultado |
|---|---|
| Luxpower LXP-LB-US | [ficha](https://luxpowertek.com/wp-content/uploads/2025/09/LXP-LB-US-12K-Datasheet.pdf) |
| Luxpower, batería de pared y de rack | [catálogo](https://luxpowertek.com/wp-content/uploads/2026/04/LuxpowerTek-Energy-Storage-Battery-Catalogue-20260401.pdf), [Li-5](https://luxpowertek.com/wp-content/uploads/2026/03/Li-5-Datasheet.pdf) |
| Deye SG05LP2-US | [ficha](https://www.deyeinverter.com/deyeinverter/2026/04/17/BDatasheetSUN-5-12K-SG05LP2-US-SM220260415en.pdf) |
| Deye SE-F16, RW-M6.1 y SE-G5.1 Pro-B | [SE-F16](https://solartech.ro/wp-content/uploads/2026/05/Deye-SE-F16-Series_Brochure-20260403v1.1.pdf), [RW-M6.1](https://download.axilogi.com/Deye/Datasheet/RW-M6_1.pdf), [SE-G5.1](https://ussolarsupplier.com/cdn/shop/files/Deye_SE-G5.1_Pro-B_Series_Brochure.pdf) |
| Huawei SUN2000-L1 | [ficha](https://solar.huawei.com/admin/asset/v1/pro/view/1e029d00296a4b87a9823fd083db547e.pdf) |
| Solis S6-GR1P | [ficha](https://solisinverters.com/uploads/file/Solis_datasheet_S6-GR1P(2,5-6)K_LTU_V1,8_202409.pdf) |
| HinaESS PowerGem y Hi-5 | [5774](https://www.nkon.nl/amfile/file/download/file/515/product/5774), [5775](https://www.nkon.nl/es/amfile/file/download/file/517/product/5775); aspecto de la Max en [Suministros del Sol](https://suministrosdelsol.com/es/baterias-de-litio-weco/2806-weco-16k0-lv-bateria-litio.html) |
| WeCo 16K0-LV | Ficha en la carpeta de material; [producto](https://wecobatteries.com/product/16k0-lv/) y [manual V2.1](https://wecobatteries.com/wp-content/uploads/weco-docs/4101/34003f1824cd122201e52779833d0f9e.pdf) de WeCo; la parte de atrás, en [Suministros del Sol](https://suministrosdelsol.com/es/baterias-de-litio-weco/2806-weco-16k0-lv-bateria-litio.html); [aspecto](https://nastechsolar.com/solar-storage/weco-16-07kwh-low-voltage-battery/) |
| Luxpower SNA, Deye SG05LP1, WeCo XT | Fichas del fabricante en la carpeta de material |
| WeCo XTS | Manual y ficha para Latinoamérica (10 de julio de 2026) y fotos de un equipo instalado, en la carpeta de material |

**WeCo XTS.** Está modelado entero aquí, sin mallas ni imágenes de WeCo; el logotipo está redibujado y es una pieza aparte. La marca y el logotipo WeCo son de WeCo Srl y solo se usan
para identificar su equipo. El QR del módulo Wi-Fi es de muestra. Las medidas son las del plano del manual (figura 2-2): tapa de 425,4 × 792 mm, 843,2 mm con los prensaestopas y 280 mm
de fondo, 295 con el soporte. La tabla de la ficha dice 450 × 846 × 280 y su dibujo, 420 × 789 × 255; donde no coinciden, manda el plano. En color y acabado mandan las fotos.

**WeCo 16K0-LV.** Igual que el XTS: modelado entero aquí, sin mallas, fotos ni texturas de WeCo; logotipo y letras redibujados y en piezas aparte. No lleva número de serie ni etiqueta de datos. Las medidas salen del
plano de la ficha (480 × 262 × 1000 mm con ruedas) y, atrás, del plano del manual. El manual dice 282 mm de fondo porque cuenta lo que sobresale, y dibuja mayor el logotipo y menor la tapa del costado: ahí manda la ficha,
que coincide con sus fotos.
