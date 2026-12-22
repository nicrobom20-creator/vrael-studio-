"""Rebuild VRAEL's aerofoil mark and GLB using Blender 4.3 from the repository root."""
import bpy
import math
from math import sin,cos,pi,exp,sqrt
from pathlib import Path
from array import array

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine='CYCLES'
bpy.context.preferences.filepaths.save_version=0
sc.cycles.samples=7
sc.cycles.max_bounces=3
sc.cycles.use_denoising=False
sc.render.film_transparent=True
sc.render.resolution_x=1280
sc.render.resolution_y=720
sc.render.resolution_percentage=100
sc.render.fps=24
sc.render.use_persistent_data=True
sc.render.image_settings.file_format='PNG'
sc.render.image_settings.color_mode='RGBA'
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.frame_start=1
sc.frame_end=60
def material(name,rgb,metal,rough,lum=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    node=m.node_tree.nodes.get('Principled BSDF')
    for key,value in [('Base Color',(*rgb,1)),('Roughness',rough),('Metallic',metal),('Emission Color',(*rgb,1)),('Emission Strength',lum)]:
        node.inputs[key].default_value=value
    m.diffuse_color=(*rgb,1)
    return m
materials = {
 'Skin':material('Titanium',(.36,.42,.55),1,.067),
 'Spine':material('Carbon',(.065,.083,.125),.95,.28),
 'Fin':material('Nickel',(.36,.44,.58),1,.15),
 'Blue':material('Cobalt',(.001,.043,1),.3,.16,2.4),
 'Core':material('Optic',(.12,.51,1),.2,.1,3)
}
def link(ob):
    sc.collection.objects.link(ob)
    return ob
# The foil sections are swept along two different spines. The rounding is
# part of the mesh so Cycles, the exported model and the browser agree.
def layer(side,name,base,half,scale,detail=False):
    section=[]
    for j in range(17 if detail else 9):
        u=-.95+1.9*j/(16 if detail else 8)
        section.append((u,1+.66*(1-u*u)))
    section += [(.982,.91),(.998,.74),(1,.58),(1,-.58),(.998,-.74),(.982,-.91),(.95,-1),(0,-1.15),(-.95,-1),(-.982,-.91),(-.998,-.74),(-1,-.58),(-1,.58),(-.998,.74),(-.982,.91)]
    verts=[]; faces=[]; n=len(section)
    shape=[(0,.27),(.003,.71),(.008,.96)]+[(.014+.972*i/24,1) for i in range(25)]+[(.992,.95),(.997,.74),(1,.28)]
    for k,(v,r) in enumerate(shape):
        for j,(u,h) in enumerate(section):
            t=.05+.95*v
            f=(u*scale*(.92+.08*r)+1)*.5
            topX,topY=((-3.05+2.55*f,2.39-1.6*f) if side==0 else (-.03+3.1*f,.79+1.77*f))
            tip=-.75 if side==0 else -.57
            x=tip*(1-t)+topX*t
            y=-2.79*(1-t)+topY*t
            z=(base+h*half*r)*(.31+.69*sqrt(t))
            roll=(-1 if side else 1)*(.18*sin(4*t)+.18)
            z+=roll*u*t+.10*sin(pi*t)
            verts.append((x,y,z))
            if k:
                a=(k-1)*n+j; b=(k-1)*n+(j+1)%n
                faces.append((a,b,b+n,a+n))
    m=len(verts)
    faces += [tuple(reversed(range(n))),tuple(range(m-n,m))]
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    mesh.materials.append(materials[name])
    for f in mesh.polygons: f.use_smooth=len(f.vertices)==4
    obj=link(bpy.data.objects.new(('Left' if side==0 else 'Right')+'_'+name,mesh))
    return obj
parts=[[],[]]
for side in range(2):
    for name,z,h,w in [('Spine',-.24,.16,.96),('Fin',-.42,.047,.99),('Fin',-.26,.04,1),('Fin',-.10,.04,1),('Blue',.015,.064,.985),('Core',.092,.014,.99),('Skin',.252,.145,1)]:
        parts[side].append(layer(side,name,z,h,w,name=='Skin'))
bpy.ops.export_scene.gltf(filepath=str(root/'assets/foil.glb'),export_yup=False,export_animations=False,export_texcoords=False)
rig=link(bpy.data.objects.new('Carrier',None))
for side,group in enumerate(parts):
    wing=link(bpy.data.objects.new('Assembly%02d'%side,None))
    wing.parent=rig
    for part in group: part.parent=wing
    for frame,gap in [(1,.78),(28,.08),(45,0),(60,0)]:
        wing.location.x=(1 if side else -1)*gap
        wing.rotation_euler.y=(1 if side else -1)*gap*.9
        for key in ['location','rotation_euler']: wing.keyframe_insert(data_path=key,frame=frame)
cam=link(bpy.data.objects.new('Lens',bpy.data.cameras.new('Lens')))
sc.camera=cam
cam.data.lens=46
for frame,dist,pitch,yaw,roll in [(1,6.6,-.38,1.12,-.38),(22,11,.05,.27,-.23),(47,16.3,.12,-.27,.09),(60,16.6,.10,-.32,.1)]:
    cam.location=(0,0,dist)
    cam.keyframe_insert(data_path='location',frame=frame)
    rig.rotation_euler=(pitch,yaw,roll)
    rig.keyframe_insert(data_path='rotation_euler',frame=frame)
# Hand-specified softboxes in a linear HDR environment, packed into the blend.
w,h=512,256
hdr=bpy.data.images.new('Strip studio',width=w,height=h,float_buffer=True)
pixels=array('f')
for iy in range(h):
    lat=pi*((iy+.5)/h-.5)
    for ix in range(w):
        lon=2*pi*((ix+.5)/w-.5)
        x,y,z=cos(lat)*cos(lon),-cos(lat)*sin(lon),sin(lat)
        def band(u,width):return exp(-(u/width)**2)
        q=y+.57*x
        white=.01+band(q+.57,.13)*1.2+band(q-.33,.07)*6+band(q+.64,.043)*9+band(x-.71,.04)*4+band(x+.85,.08)*7+band(z+.3,.23)*2
        blue=band(q+.16,.065)*2+band(x+.6,.12)*1.5
        pixels.extend((white*.92,white*.96+blue*.12,white+blue,1))
hdr.pixels.foreach_set(pixels)
hdr.pack()
world=bpy.data.worlds.new('Studio')
sc.world=world
world.use_nodes=True
tree=world.node_tree
env=tree.nodes.new('ShaderNodeTexEnvironment')
env.image=hdr
tree.links.new(env.outputs[0],tree.nodes.get('Background').inputs[0])
sc.frame_set(53)
sc.render.filepath='//frames/foil-'
bpy.ops.wm.save_as_mainfile(filepath=str(root/'design/VRAEL.blend'))
