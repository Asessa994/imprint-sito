"""Quaderno che si apre, per la pagina Contattaci.
Parte dal quaderno IMPRINT del sito (public/assets/models/notebook.glb, copertina IMPRINT) e aggiunge l'animazione
"Apri": la copertina gira attorno alla spirale fino a 180° (aperto, piatto, a sinistra delle pagine).
Il sito non la "suona": la usa come una manopola (contatti.js imposta il tempo: 0 = chiuso, 0,15 = socchiuso, 1 = aperto).
Uso (dalla cartella sito-astro):
  blender --background --factory-startup --python tools/modelli/prepara-quaderno.py -- public/assets/models/notebook.glb public/assets/models/quaderno.glb"""
import bpy, sys, math
from mathutils import Vector

src, dst = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
meshes = [o for o in scene.objects if o.type == 'MESH']

# niente gerarchia né scale strane: tutto applicato, misure in metri
for o in bpy.context.view_layer.objects:
    o.select_set(o in meshes)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(scene.objects):
    if o.type != 'MESH':
        bpy.data.objects.remove(o, do_unlink=True)

cover = bpy.data.objects['Top_Cover']
ring = bpy.data.objects['Ring']
rb = [ring.matrix_world @ Vector(c) for c in ring.bound_box]
cb = [cover.matrix_world @ Vector(c) for c in cover.bound_box]
hinge = Vector(((min(v.x for v in rb) + max(v.x for v in rb)) / 2,      # asse della spirale
                (min(v.y for v in rb) + max(v.y for v in rb)) / 2,
                (min(v.z for v in cb) + max(v.z for v in cb)) / 2))
print('CERNIERA', [round(c, 4) for c in hinge], 'copertina x', round(min(v.x for v in cb), 4), round(max(v.x for v in cb), 4), 'y', round(min(v.y for v in cb), 4))

# origine della copertina sulla cerniera
scene.cursor.location = hinge
for o in scene.objects:
    o.select_set(o == cover)
bpy.context.view_layer.objects.active = cover
bpy.ops.object.origin_set(type='ORIGIN_CURSOR')

# animazione "Apri": 0 → -180° attorno a Z (la copertina viene verso chi guarda, che sta a -Y, e va a sinistra)
scene.render.fps = 24
scene.frame_start, scene.frame_end = 0, 24
cover.rotation_mode = 'XYZ'
cover.rotation_euler = (0, 0, 0); cover.keyframe_insert('rotation_euler', frame=0)
cover.rotation_euler = (0, 0, math.radians(-179.5)); cover.keyframe_insert('rotation_euler', frame=24)
act = cover.animation_data.action; act.name = 'Apri'
try:
    for fc in act.fcurves:
        for k in fc.keyframe_points: k.interpolation = 'LINEAR'
except AttributeError:                                 # Blender 5: canali dentro gli strati dell'azione
    for layer in act.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    for k in fc.keyframe_points: k.interpolation = 'LINEAR'

pts = [o.matrix_world @ Vector(c) for o in scene.objects if o.type == 'MESH' for c in o.bound_box]
print('MISURE chiuso', [round(min(p[i] for p in pts), 4) for i in range(3)], [round(max(p[i] for p in pts), 4) for i in range(3)])
pages = bpy.data.objects['Pages_2']
pb = [pages.matrix_world @ Vector(c) for c in pages.bound_box]
print('PAGINA davanti x', round(min(v.x for v in pb), 4), round(max(v.x for v in pb), 4), 'z', round(min(v.z for v in pb), 4), round(max(v.z for v in pb), 4), 'y', round(min(v.y for v in pb), 4))
meshes = [o for o in scene.objects if o.type == 'MESH']
for o in scene.objects:
    o.select_set(o.type == 'MESH')
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', use_selection=True, export_animations=True,
                          export_animation_mode='ACTIONS', export_draco_mesh_compression_enable=False, export_yup=True)
print('OK', dst)
