"""WeCo XTS y 16K0-LV ligeros para la app, con cada pieza por su nombre en español. blender -b -P xts_glb.py -- <salida.glb> [tope de triángulos] [pieza]
La tapa de abajo gira sobre su bisagra (origen de `tapa_inferior`, eje vertical; -112° = abierta), el módulo Wi-Fi sale hacia abajo y el logo es una pieza aparte.
En la batería se pueden quitar las tapas de atrás y del costado, la antena, el logotipo y las letras."""
import os
import sys

import bmesh
import bpy

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")]
import colector
import kit

arg = sys.argv[sys.argv.index("--") + 1:]
sal, tope, pieza = arg[0], int((arg[1:] or [60000])[0]), (arg[2:] or ["weco-xts"])[0]
# de: marca de sus objetos; luz: lo que sale encendido; fijas: no se aligeran; peso: las que se aligeran de más; chapa: material fino que se deja igual
CONF = {"weco-xts": dict(de="xts", luz={"XTS_logo": (.10, 1.0, .35)}, chapa="XTS_chapa", peso={"caja_trasera": .17},      # las rejillas de los ventiladores se llevan un tercio del total
                         fijas=("tapa_superior", "tapa_inferior", "logo_luz", "letras_xts_series", "rotulos", "pegatina_aviso")),
        "weco-bateria-16k": dict(de="w16", luz={"F_luz": (.05, 1.0, .30)}, chapa="W16_chapa", peso={},
                                 fijas=("tapa_superior", "zocalo", "frente", "caja", "asas", "luz_estado", "ranura_luz", "logo_weco", "letras_16k0", "letras_battery", "tapa_trasera", "rotulos_conexiones_sin_confirmar"))}[pieza]
s = kit.nueva_escena(1, 1)
colector.construye(pieza)
NOTA = "Posición del dibujo del manual; colores supuestos. No usar para guiar a nadie."
for o in s.collection.all_objects:
    if o.name.endswith("_sin_confirmar"):
        o["sin_confirmar"] = NOTA
if sal.endswith(".glb"):                                               # el completo, con sus materiales y las imágenes dentro
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=sal[:-4] + ".blend", compress=True)
bpy.context.view_layer.update()
obs = [o for o in s.collection.all_objects if o.get("de") == CONF["de"]]
for o in list(bpy.data.objects):
    if o not in obs:
        bpy.data.objects.remove(o)
tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)

# Materiales sin nada procedural: color, metal, rugosidad y, en los rótulos, su imagen.
luz = CONF["luz"]
for m in {q.material for o in obs for q in o.material_slots if q.material}:
    nt = m.node_tree
    p = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
    img = next((l.from_node.image for l in nt.links if l.to_node == p and l.to_socket.name == "Base Color" and l.from_node.type == "TEX_IMAGE"), None)
    alfa = any(l.to_node == p and l.to_socket.name == "Alpha" for l in nt.links)
    v = {k: p.inputs[k].default_value for k in ("Metallic", "Roughness")}
    base = tuple(p.inputs["Base Color"].default_value)
    r = next((l.from_node for l in nt.links if l.to_node == p and l.to_socket.name == "Roughness"), None)
    nt.nodes.clear()
    out, b = nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(b.outputs[0], out.inputs[0])
    b.inputs["Base Color"].default_value, b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value = base, v["Metallic"], .5 if r else v["Roughness"]
    if img:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = img
        nt.links.new(t.outputs[0], b.inputs["Base Color"])
        if alfa:
            nt.links.new(t.outputs[1], b.inputs["Alpha"])
    if m.name in luz:
        b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = (*luz[m.name], 1), 1.0
    m.use_backface_culling = False

antes = {o.name: tri(o) for o in obs}
for o in obs:                                                          # primero lo que no cambia la forma
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.dissolve_limit(bm, angle_limit=.035, verts=bm.verts, edges=bm.edges, delimit={"MATERIAL", "UV", "SHARP"})
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
medio = {o.name: tri(o) for o in obs}
FIJAS, PESO, CHAPA = CONF["fijas"], CONF["peso"], CONF["chapa"]
libres = [o for o in obs if o.name not in FIJAS]
queda, suma = tope * .97 - sum(tri(o) for o in obs if o.name in FIJAS), sum(tri(o) * PESO.get(o.name, 1) for o in libres)


def aligera(o, f):
    d = o.modifiers.new("ligero", "DECIMATE")
    d.ratio = f
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=d.name)


def solo(*os_):
    bpy.ops.object.select_all(action="DESELECT")
    for x in os_:
        x.select_set(True)
    bpy.context.view_layer.objects.active = os_[0]


for o in libres:                                                       # las chapas no se tocan: son finas y, al aligerarlas, sus dos caras se cruzan
    f = min(1, queda / suma) * PESO.get(o.name, 1)
    if f >= 1:
        continue
    if not any(q.material and q.material.name == CHAPA for q in o.material_slots):
        aligera(o, f)
        continue
    n, total = o.name, tri(o)
    solo(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")
    P = list(bpy.context.selected_objects)
    mat = lambda x: x.data.materials[x.data.polygons[0].material_index].name
    chapa = [x for x in P if mat(x) == CHAPA]
    resto = [x for x in P if x not in chapa]
    g = max(.05, (total * f - sum(map(tri, chapa))) / max(1, sum(map(tri, resto))))
    for x in resto:
        if g < 1:
            aligera(x, g)
    solo(o, *[x for x in P if x != o])
    bpy.ops.object.join()
    o.name = o.data.name = n
for o in obs:                                                          # caras grandes lisas: que mande su propia normal y no la del canto
    d = o.modifiers.new("normales", "WEIGHTED_NORMAL")
    d.mode, d.weight, d.keep_sharp = "FACE_AREA", 100, True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=d.name)
for o in obs:
    print("PIEZA", o.name, antes[o.name], medio[o.name], tri(o), "de", o.parent.name if o.parent else "-", [round(c, 4) for c in o.matrix_world.translation])
print("TOTAL", sum(antes.values()), sum(medio.values()), sum(tri(o) for o in obs))
bpy.ops.export_scene.gltf(filepath=sal, export_format="GLB", export_extras=True, export_yup=True, export_cameras=False, export_lights=False, export_apply=False, export_image_format="AUTO")
print("GLB", os.path.getsize(sal), flush=True)
