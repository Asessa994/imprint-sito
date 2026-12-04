# Reimporta un GLB compresso con Draco e lo riesporta senza Draco (per model-viewer senza decoder esterno).
# Uso: blender --background --factory-startup --python senza_draco.py -- in.glb out.glb [oggetto rapporto]
# Con "oggetto rapporto" alleggerisce quella mesh (Decimate) prima di esportare.
import bpy, sys
args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[0], args[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
if len(args) >= 4:
    ob = bpy.data.objects[args[2]]
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True)
    mod = ob.modifiers.new('Alleggerisci', 'DECIMATE'); mod.ratio = float(args[3])
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    print('triangoli', sum(len(p.vertices) - 2 for p in ob.data.polygons))
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_draco_mesh_compression_enable=False,
                          export_animations=True, export_image_format='AUTO', export_yup=True)
print('OK', dst)
