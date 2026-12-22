"""Rebuild with blender -b -t 4 --python-exit-code 1 -P blender/specimens.py"""
import bpy
from math import sin, cos, pi
from mathutils import Vector
from pathlib import Path

root = Path(__file__).resolve().parents[1]
out = root / 'public/specimens'
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 36
scene.cycles.use_denoising = False
bpy.context.preferences.filepaths.save_version = 0
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'Standard'
world = bpy.data.worlds.new("Sky")
world.color = (.45, .52, .65)
scene.world = world
mat = bpy.data.materials.new('Plumage and shell')
mat.use_nodes = True
nodes = mat.node_tree.nodes
attr = nodes.new('ShaderNodeVertexColor')
attr.layer_name = 'Color'
mat.node_tree.links.new(attr.outputs[0], nodes['Principled BSDF'].inputs['Base Color'])
nodes['Principled BSDF'].inputs['Roughness'].default_value = .64

def rgb(code):
    return [int(code[i:i+2],16)**2.2 / 255**2.2 for i in (0,2,4)] + [1]

def mesh(name, vs, fs, colors):
    m = bpy.data.meshes.new(name)
    m.from_pydata([Vector(p)*.001 for p in vs], [], fs)
    m.materials.append(mat)
    layer = m.color_attributes.new(name='Color', type='BYTE_COLOR', domain='POINT')
    for v,c in zip(layer.data,colors):
        v.color = rgb(c)
    for p in m.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, m)
    scene.collection.objects.link(o)
    return o

def lathe(name, rings, sides, color, warp=lambda x,y,z:(x,y,z)):
    vs,fs,cs = [],[],[]
    for i,(z,r) in enumerate(rings):
        for j in range(sides):
            a = j*2*pi/sides
            p = warp(r*cos(a), r*sin(a), z)
            vs.append(p)
            cs.append(color(*p) if callable(color) else color)
            if i:
                k = i*sides+j
                l = i*sides+(j+1)%sides
                fs.append((k-sides,l-sides,l,k))
    return mesh(name,vs,fs,cs)

def oval(name,p,r,col,angle=0,n=12):
    def warp(x,y,z):
        return p[0]+x*r[0]*cos(angle)-z*r[2]*sin(angle), p[1]+y*r[1], p[2]+z*r[2]*cos(angle)+x*r[0]*sin(angle)
    return lathe(name,[(-cos(i*pi/(n//2)),sin(i*pi/(n//2))) for i in range(n//2+1)],n,col,warp)

def taper(name,a,b,r,t,col):
    vec = Vector(b)-Vector(a)
    rot = vec.to_track_quat('Z','Y')
    lathe(name,[(0,0),(0,r),(vec.length,t),(vec.length,0)],8,col,lambda x,y,z:Vector(a)+rot@Vector((x,y,z)))

def export(name):
    bpy.ops.object.select_all(action='DESELECT')
    parts = [o for o in scene.objects if o.type=='MESH' and not o.hide_render]
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    bpy.ops.export_scene.gltf(filepath=str(out/(name+'.glb')),use_selection=True,
        export_format='GLB',export_vertex_color='ACTIVE',export_materials='NONE',export_texcoords=False)
    return obj

ink, white = '101a25','fff9e6'
def breast(x,y,z):
    if z>57 and x<6:
        return '82853d'
    if (x>14 or z<34) and abs(y)<5.2:
        return ink
    return 'f5c52e' if z>30 else 'f2dc79'

oval('Body',(-3,0,49),(42,27,29),breast,.44,40)
oval('Crown',(27,0,76),(24,21,21),ink,.1,32)
oval('Bib',(26,0,60),(15,14,15),ink,.35,20)
for side in [-1,1]:
    def pair(name,p,r,col,angle=0,n=12):
        oval(name,(p[0],side*p[1],p[2]),r,col,angle,n)
    pair('Cheek',(26,17,71),(15.5,4.6,9),white,-.17,24)
    pair('Iris',(39,17.6,81),(3.8,2.1,3.8),'574533',0,16)
    pair('Pupil',(39.4,18.3,81.1),(3.3,2,3.3),'06090b',0,16)
    pair('Glint',(40.3,20,82.5),(.86,.5,.86),'ffffff')
    for j in range(4):
        pair('Tail',(-59,1.3+j*2.6,34+j*.4),(37-j,2.8,1.5),'566474' if j<3 else 'aaaeb0',.19)
    pair('Wing',(-13,20,52),(35,8.5,16),'4d5a67',.44,24)
    for j in range(7):
        pair('Primary',(-33+j*2,20+j*.98,50-j*2.8),(28-j,2.7,3.4),['8191a0','465265'][j%2],.32+j*.039)
    pair('Coverts',(-7,24,56),(23,5.4,11.8),'6c7983',.49,20)
    pair('Wing bar',(-14,28.5,53),(10,1.5,1.8),white,-.84,16)
    pair('Mantle',(-4,14,68),(23,7,9),'85904b',.4,16)
    ankle=(3,side*10,3)
    taper('Leg',(-4,side*10,29),ankle,2.2,1.3,'545157')
    for d in [-1,0,1,2]:
        end = (17-abs(d)*3 if d!=2 else -7,side*(10+d*3),1)
        taper('Toe',ankle,end,1.2,.6,'605858')
        taper('Claw',end,(end[0]+(1 if d!=2 else -1),end[1],-1),.7,.1,ink)
taper('Upper beak',(46,0,78),(67,0,77),5,.25,'283342')
taper('Lower beak',(46,0,74),(66,0,76.8),3,.2,'55616b')
bird = export('great-tit')
bird.hide_render = True
lathe('Nut',[(-14,0),(-12,1.5),(-11,3),(-9,6),(-5,8),(2,8.8),(7,8),(9,0)],20,
      lambda x,y,z:'d99149' if z<-8 else ('ac5d28' if abs(x)%3<1 else 'bb7134'))
lathe('Cupule',[(4,0),(4,9.5),(5,10),(7,9.7),(10,8),(12,4),(12,0)],20,'63432c')
for j,(z,r) in enumerate([(5.2,9.7),(7.5,9),(9.6,7.6),(11,5.3)]):
    for i in range(14-j*2):
        a = (i+.5*j)*2*pi/(14-j*2)
        oval('Scale',(r*cos(a),r*sin(a),z),(1.6,1.6,1.5),['926942','795637','9b754b'][(i+j)%3],0,6)
taper('Stalk',(0,0,11),(2,0,16),1.5,.9,'69462a')
nut = export('acorn')
nut.location = (.095,0,.014)
bird.hide_render = False
bpy.ops.object.camera_add(location=(.17,-.55,.19))
cam = scene.camera = bpy.context.object
cam.data.type='ORTHO'
cam.data.clip_start=.001
cam.data.ortho_scale=.265
cam.rotation_euler = (Vector((.012,0,.043))-cam.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.light_add(type='AREA',location=(.12,-.22,.36))
light=bpy.context.object
light.data.energy=1.8
light.data.shape='DISK'
light.data.size=.3
light.rotation_euler=(-light.location).to_track_quat('-Z','Y').to_euler()
scene.render.resolution_x,scene.render.resolution_y=1100,660
scene.render.filepath=str(out/'specimens.png')
bpy.ops.wm.save_as_mainfile(filepath=str(root/'blender/specimens.blend'),compress=True)
bpy.ops.render.render(write_still=True)
