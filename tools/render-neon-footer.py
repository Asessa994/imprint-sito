"""Insegna neon "Fa'e press" per il footer del sito: due immagini (accesa e spenta) sul colore del footer.
Parte da neon.blend (creato da crea_neon.py): toglie la parete a doghe, mette come sfondo il colore del footer
e inquadra solo i tubi, con il bagliore del compositor.
Uso (dalla cartella sito-astro):
  blender --background ../neon.blend --python tools/render-neon-footer.py -- public/assets/footer "#071b2e"
Crea: neon-acceso.webp, neon-spento.webp"""
import bpy, sys, os, math
from mathutils import Vector

out_dir, hex_bg = sys.argv[sys.argv.index("--") + 1:][:2]
out_dir = os.path.abspath(out_dir); os.makedirs(out_dir, exist_ok=True)
scene = bpy.context.scene


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


bg = tuple(srgb_to_linear(int(hex_bg.lstrip('#')[i:i + 2], 16) / 255) for i in (0, 2, 4))

# via parete, fondo e luce: restano solo i tubi
for name in ("Doghe", "Fondo", "Luce_ambiente"):
    ob = bpy.data.objects.get(name)
    if ob:
        bpy.data.objects.remove(ob, do_unlink=True)
world = scene.world
world.node_tree.nodes["Background"].inputs["Color"].default_value = (*bg, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
scene.view_settings.view_transform = 'Standard'   # lo sfondo resta esattamente il colore del footer
scene.view_settings.look = 'None'

# inquadratura: solo l'insegna, con margine per il bagliore
tubes = [o for o in scene.objects if o.type == 'CURVE']
deps = bpy.context.evaluated_depsgraph_get()
pts = []
for o in tubes:
    ev = o.evaluated_get(deps); me = ev.to_mesh()
    pts += [ev.matrix_world @ v.co for v in me.vertices]; ev.to_mesh_clear()
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
c = (lo + hi) / 2; w = hi.x - lo.x; h = hi.z - lo.z
margin = 1.5
aspect = (w * margin) / (h * margin)
cam = scene.camera
cam.data.type = 'ORTHO'
cam.data.ortho_scale = max(w, h * aspect) * margin
cam.location = (c.x, -2.25, c.z); cam.rotation_euler = (math.radians(90), 0, 0)
scene.render.resolution_x = 1600
scene.render.resolution_y = round(1600 / aspect)
scene.render.resolution_percentage = 100
scene.cycles.samples = 160
print("INQUADRATURA", round(w, 3), round(h, 3), scene.render.resolution_x, scene.render.resolution_y)


def set_neon(on):
    for m in bpy.data.materials:
        if not m.name.startswith("Neon_"):
            continue
        nt = m.node_tree
        em = next(n for n in nt.nodes if n.type == 'EMISSION')
        mr = next(n for n in nt.nodes if n.type == 'MAP_RANGE')
        if not hasattr(m, "_col"):
            pass
        key = "acceso_" + m.name
        if key not in scene:
            scene[key] = list(em.inputs["Color"].default_value)[:3] + [mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value]
        r, g, b, tmin, tmax = scene[key]
        if on:
            em.inputs["Color"].default_value = (r, g, b, 1)
            mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = tmin, tmax
        else:
            # vetro spento: tubo chiaro e opaco, senza bagliore (sotto la soglia del compositor)
            gray = (r + g + b) / 3
            em.inputs["Color"].default_value = (gray * .55 + .25, gray * .55 + .27, gray * .55 + .3, 1)
            mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = .32, .12


for on, name in ((True, "neon-acceso"), (False, "neon-spento")):
    set_neon(on)
    png = os.path.join(out_dir, "_" + name + ".png")
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGB'
    scene.render.filepath = png
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(png)
    scene.render.image_settings.file_format = 'WEBP'; scene.render.image_settings.quality = 88
    img.save_render(os.path.join(out_dir, name + ".webp"), scene=scene)
    bpy.data.images.remove(img); os.remove(png)
    print("FATTO", name, os.path.getsize(os.path.join(out_dir, name + ".webp")) // 1024, "KB")
