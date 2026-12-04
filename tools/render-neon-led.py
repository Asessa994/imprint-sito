"""Insegna "Fa'e press" del footer nello stile del modello "Neon Sign Cherry" (CC0, Marcel Plagmann / plaggy.net):
tubi "LED neon flex" (silicone lattiginoso, più profondi che larghi, faccia davanti che si illumina) montati su un'unica
lastra di plexiglas trasparente con gli angoli arrotondati.
Parte da neon.blend (stessi tracciati di "Fa'e", "press" e dell'impronta), rende due immagini sul colore del footer:
  blender --background ../neon.blend --python tools/render-neon-led.py -- public/assets/footer "#071b2e" [anteprima]
Crea: neon-acceso.webp, neon-spento.webp (1600×1146, come prima). Con "anteprima" rende piccolo e veloce in PNG."""
import bpy, sys, os, math
from mathutils import Vector, Matrix, Euler

args = sys.argv[sys.argv.index("--") + 1:]
out_dir, hex_bg = os.path.abspath(args[0]), args[1]
preview = len(args) > 2 and args[2] == "anteprima"
os.makedirs(out_dir, exist_ok=True)
scene = bpy.context.scene
W, H = 1600, 1146                     # stesse misure delle immagini attuali (Footer.astro / footer.css)

TUBE_W = 0.0062                       # mezza larghezza del tubo LED (12 mm)
TUBE_DEPTH = 1.65                     # profondità / larghezza del profilo
PLATE_R = 0.06                        # quanto la lastra sborda attorno ai tubi
PLATE_CORNER = 0.05                   # raggio degli angoli della lastra
PLATE_T = 0.005                       # spessore lastra (5 mm)
CAM_YAW, CAM_PITCH = -16, 7           # vista un po' di lato e dall'alto: si vede lo spessore


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


bg = tuple(srgb_to_linear(int(hex_bg.lstrip('#')[i:i + 2], 16) / 255) for i in (0, 2, 4))

for name in ("Doghe", "Fondo", "Luce_ambiente"):
    ob = bpy.data.objects.get(name)
    if ob:
        bpy.data.objects.remove(ob, do_unlink=True)
world = scene.world
world.node_tree.nodes["Background"].inputs["Color"].default_value = (*bg, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'

tubes = [bpy.data.objects[n] for n in ("Neon_Fae", "Neon_impronta", "Neon_press")]


def select_only(obs, active):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


# ---------- lastra di plexiglas, una sola: rettangolo con gli angoli arrotondati dietro tutta l'insegna
# (sborda di PLATE_R dai tubi). Curva estrusa di 5 mm con lo spigolo arrotondato. ----------
import numpy as np
deps = bpy.context.evaluated_depsgraph_get()
pts2 = []
for t in tubes:
    ev = t.evaluated_get(deps); me = ev.to_mesh()
    pts2 += [((ev.matrix_world @ v.co).x, (ev.matrix_world @ v.co).z) for v in me.vertices]; ev.to_mesh_clear()
pts2 = np.array(pts2)
(ax, az), (bx, bz) = pts2.min(0) - PLATE_R, pts2.max(0) + PLATE_R
r = PLATE_CORNER
line = []
for cx_, cz_, a0 in ((bx - r, bz - r, 0), (ax + r, bz - r, 90), (ax + r, az + r, 180), (bx - r, az + r, 270)):
    for a in np.linspace(a0, a0 + 90, 12):
        line.append((cx_ + r * math.cos(math.radians(a)), cz_ + r * math.sin(math.radians(a))))
line = np.array(line)
print("LASTRA misure", np.round(line.max(0) - line.min(0), 3))
cu = bpy.data.curves.new("Lastra", 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
cu.extrude = PLATE_T / 2 - 0.0016; cu.bevel_depth = 0.0016; cu.bevel_resolution = 4
sp = cu.splines.new('POLY'); sp.points.add(len(line) - 1); sp.use_cyclic_u = True
for pt, (x, z) in zip(sp.points, line):
    pt.co = (x, z, 0, 1)
plate = bpy.data.objects.new("Lastra", cu); scene.collection.objects.link(plate)
plate.rotation_euler = (math.radians(90), 0, 0)      # piano locale XY -> piano XZ dell'insegna, spessore lungo Y
plate.location.y = TUBE_W * TUBE_DEPTH + 0.0008 + PLATE_T / 2

acrylic = bpy.data.materials.new("Plexiglas"); acrylic.use_nodes = True
acrylic.node_tree.nodes.clear()
p = acrylic.node_tree.nodes.new('ShaderNodeBsdfPrincipled')
acrylic.node_tree.links.new(p.outputs[0], acrylic.node_tree.nodes.new('ShaderNodeOutputMaterial').inputs["Surface"])
# plexiglas leggermente satinato (come nel modello): si vede la sagoma ritagliata e raccoglie la luce dei tubi
p.inputs["Base Color"].default_value = (0.80, 0.86, 0.94, 1)
p.inputs["Roughness"].default_value = 0.1
p.inputs["IOR"].default_value = 1.49
p.inputs["Transmission Weight"].default_value = 0.97
p.inputs["Coat Weight"].default_value = 0.35
p.inputs["Coat Roughness"].default_value = 0.05
plate.data.materials.append(acrylic)

# ---------- tubi LED flex: profilo ovale più profondo che largo, silicone + luce ----------
# (luce, silicone spento, intensità): il bianco caldo si "impasta" prima, quindi è più basso
LED = {"Neon_bianco_caldo": ((1.0, 0.80, 0.52), (0.86, 0.80, 0.70), 0.42),
       "Neon_azzurro": ((0.0, 0.78, 1.0), (0.62, 0.86, 0.95), 0.75)}
switches = []
for name, (glow, body, power) in LED.items():
    m = bpy.data.materials[name]; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    pb = nt.nodes.new('ShaderNodeBsdfPrincipled')
    pb.inputs["Base Color"].default_value = (*body, 1)
    pb.inputs["Roughness"].default_value = 0.42
    pb.inputs["Subsurface Weight"].default_value = 0.35
    pb.inputs["Subsurface Radius"].default_value = (0.01, 0.01, 0.01)
    pb.inputs["Coat Weight"].default_value = 0.25
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs["Color"].default_value = (*glow, 1)
    lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs["Blend"].default_value = 0.3
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs["To Min"].default_value = 9.0 * power; mr.inputs["To Max"].default_value = 3.5 * power
    on = nt.nodes.new('ShaderNodeValue'); on.name = "Accensione"; on.outputs[0].default_value = 1.0
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
    base = nt.nodes.new('ShaderNodeMath'); base.operation = 'ADD'; base.name = "Fioco"   # luce minima a insegna spenta
    add = nt.nodes.new('ShaderNodeAddShader')
    nt.links.new(lw.outputs["Facing"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], mul.inputs[0]); nt.links.new(on.outputs[0], mul.inputs[1])
    nt.links.new(mul.outputs[0], base.inputs[0]); nt.links.new(base.outputs[0], em.inputs["Strength"])
    em["luce"] = glow; em["spento"] = body
    nt.links.new(pb.outputs[0], add.inputs[0]); nt.links.new(em.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs["Surface"])
    switches.append(on)
for t in tubes:
    t.data.bevel_mode = 'ROUND'; t.data.bevel_depth = TUBE_W; t.data.bevel_resolution = 6
    t.scale.y = TUBE_DEPTH

# luce morbida grande, davanti e appena sopra, centrata sull'insegna: illumina in modo uniforme silicone e lastra
# (a insegna accesa è bassa: la luce la fanno i tubi)
ld = bpy.data.lights.new("Luce_lastra", 'AREA'); ld.shape = 'DISK'; ld.size = 3.0; ld.color = (0.9, 0.94, 1.0)
lo_ = bpy.data.objects.new("Luce_lastra", ld); scene.collection.objects.link(lo_)
bbp = [plate.matrix_world @ Vector(c) for c in plate.bound_box]
centre = sum(bbp, Vector()) / 8
lo_.location = centre + Vector((0.0, -1.3, 2.4))     # alta: il riflesso sulla lastra non arriva in camera
lo_.rotation_euler = (centre - lo_.location).to_track_quat('-Z', 'Y').to_euler()
LIGHT_ON, LIGHT_OFF = 22, 40

# ---------- inquadratura: vista leggermente di lato, tutto dentro 1600×1146 con margine per il bagliore ----------
cam = scene.camera
cam.data.type = 'ORTHO'
rot = Euler((math.radians(90 - CAM_PITCH), 0, math.radians(CAM_YAW)), 'XYZ')
R = rot.to_matrix()
deps = bpy.context.evaluated_depsgraph_get()
pts = []
for o in tubes + [plate]:
    ev = o.evaluated_get(deps); me = ev.to_mesh()
    pts += [ev.matrix_world @ v.co for v in me.vertices]; ev.to_mesh_clear()
local = [R.transposed() @ p_ for p_ in pts]
lo = Vector([min(v[i] for v in local) for i in range(3)]); hi = Vector([max(v[i] for v in local) for i in range(3)])
cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
w, h = hi.x - lo.x, hi.y - lo.y
margin = 1.42
cam.data.ortho_scale = max(w * margin, h * margin * W / H)
cam.rotation_euler = rot
cam.location = R @ Vector((cx, cy, 3.0))
cam.data.clip_end = 10
scene.render.resolution_x, scene.render.resolution_y = W, H
scene.render.resolution_percentage = 35 if preview else 100
scene.cycles.samples = 48 if preview else 220
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 12; scene.cycles.transmission_bounces = 12; scene.cycles.transparent_max_bounces = 12
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind; prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices: d.use = d.type == kind
                scene.cycles.device = 'GPU'; print("SCHEDA", kind); break
        except TypeError:
            continue
except Exception as e:
    print("SOLO CPU", e)
print("INQUADRATURA", round(w, 3), round(h, 3), round(cam.data.ortho_scale, 3))

for state, name in ((1.0, "neon-acceso"), (0.0, "neon-spento")):
    for s_ in switches:
        s_.outputs[0].default_value = state
        nt_ = s_.id_data
        em_ = next(n for n in nt_.nodes if n.type == 'EMISSION')
        em_.inputs["Color"].default_value = (*(em_["luce"] if state else em_["spento"]), 1)
        nt_.nodes["Fioco"].inputs[1].default_value = 0.0 if state else 0.22
    ld.energy = LIGHT_ON if state else LIGHT_OFF
    png = os.path.join(out_dir, ("anteprima-" if preview else "_") + name + ".png")
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGB'
    scene.render.filepath = png
    bpy.ops.render.render(write_still=True)
    if preview:
        print("ANTEPRIMA", png); continue
    img = bpy.data.images.load(png)
    scene.render.image_settings.file_format = 'WEBP'; scene.render.image_settings.quality = 88
    img.save_render(os.path.join(out_dir, name + ".webp"), scene=scene)
    bpy.data.images.remove(img); os.remove(png)
    print("FATTO", name, os.path.getsize(os.path.join(out_dir, name + ".webp")) // 1024, "KB")
