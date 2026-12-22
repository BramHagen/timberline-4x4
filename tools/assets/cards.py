# Renders foliage parts straight from above to colour+alpha and normal images.
import bpy,sys,os,math
from mathutils import Vector,Matrix
argv=sys.argv[sys.argv.index('--')+1:]
blend,out,res=argv[0],argv[1],int(argv[2]); specs=argv[3:]   # name or name@axis
if blend.endswith('.blend'): bpy.ops.wm.open_mainfile(filepath=blend)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=blend)
sc=bpy.context.scene
if specs==['?']:
    for o in bpy.data.objects: print('OBJ',o.name,o.type,[round(d,2) for d in o.dimensions])
    sys.exit()
sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.cycles.use_denoising=False; sc.cycles.device='CPU'
sc.render.film_transparent=True; sc.view_settings.view_transform='Standard'; sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'; sc.render.image_settings.color_depth='8'
sc.cycles.transparent_max_bounces=32
sc.render.resolution_x=sc.render.resolution_y=res; sc.render.resolution_percentage=100
# Unlit materials: only the leaf colour and its cut-out.
for m in bpy.data.materials:
    if not m.use_nodes: continue
    nt=m.node_tree; p=next((n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'),None); o=next((n for n in nt.nodes if n.type=='OUTPUT_MATERIAL' and n.is_active_output),None)
    if not p or not o: continue
    e=nt.nodes.new('ShaderNodeEmission'); t=nt.nodes.new('ShaderNodeBsdfTransparent'); mx=nt.nodes.new('ShaderNodeMixShader')
    b=p.inputs['Base Color']
    if b.is_linked: nt.links.new(b.links[0].from_socket,e.inputs['Color'])
    else: e.inputs['Color'].default_value=b.default_value
    a=p.inputs['Alpha']
    if a.is_linked: nt.links.new(a.links[0].from_socket,mx.inputs[0])
    else: mx.inputs[0].default_value=1
    nt.links.new(t.outputs[0],mx.inputs[1]); nt.links.new(e.outputs[0],mx.inputs[2]); nt.links.new(mx.outputs[0],o.inputs['Surface'])
vl=bpy.context.view_layer; vl.use_pass_normal=True
sc.use_nodes=True; nt=sc.node_tree; nt.nodes.clear()
rl=nt.nodes.new('CompositorNodeRLayers'); fo=nt.nodes.new('CompositorNodeOutputFile'); fo.format.file_format='OPEN_EXR'; fo.base_path=out; fo.file_slots[0].path='n_'; nt.links.new(rl.outputs['Normal'],fo.inputs[0])
co=nt.nodes.new('CompositorNodeComposite'); nt.links.new(rl.outputs['Image'],co.inputs[0])
cd=bpy.data.cameras.new('c'); cam=bpy.data.objects.new('c',cd); sc.collection.objects.link(cam); sc.camera=cam; cd.type='ORTHO'; cd.clip_end=500
def bounds(o):
    dg=bpy.context.evaluated_depsgraph_get(); ev=o.evaluated_get(dg)
    pts=[]
    me=ev.to_mesh()
    pts=[ev.matrix_world@v.co for v in me.vertices]
    if len(pts)<3: pts=[ev.matrix_world@Vector(c) for c in ev.bound_box]
    lo=Vector([min(p[i] for p in pts) for i in range(3)]); hi=Vector([max(p[i] for p in pts) for i in range(3)])
    ev.to_mesh_clear(); return lo,hi
for s in specs:
    name,_,ax=s.partition('@'); ax=ax or 'z'
    o=bpy.data.objects[name]
    for x in bpy.data.objects: x.hide_render=(x is not o and x is not cam)
    for c in bpy.data.collections: c.hide_render=False
    o.hide_render=False; o.hide_viewport=False
    if name not in [x.name for x in vl.objects]: sc.collection.objects.link(o)
    lo,hi=bounds(o); c=(lo+hi)/2; d=hi-lo
    if ax=='z': cam.location=(c.x,c.y,hi.z+5); cam.rotation_euler=(0,0,0); size=max(d.x,d.y)
    elif ax=='y': cam.location=(c.x,lo.y-5,c.z); cam.rotation_euler=(math.pi/2,0,0); size=max(d.x,d.z)
    cd.ortho_scale=size*1.04
    sc.render.filepath=os.path.join(out,name+'.png'); fo.file_slots[0].path=name+'_n_'
    sc.frame_set(1); bpy.ops.render.render(write_still=True)
    print('CARD',name,[round(v,3) for v in lo],[round(v,3) for v in hi],round(size*1.04,3))
