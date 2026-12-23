import bpy as b, math, os, sys
from math import sin,cos,pi
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
s.render.engine='CYCLES'
pref=b.context.preferences.addons['cycles'].preferences
pref.compute_device_type='OPTIX'
pref.get_devices()
for dev in pref.devices:dev.use=dev.type=='OPTIX'
s.cycles.device='GPU'
s.cycles.samples=16;s.render.use_persistent_data=True
s.cycles.use_denoising=True
s.world=b.data.worlds.new('Studio')
s.world.color=(.29,.32,.46)
s.view_settings.look='AgX - Medium High Contrast'
s.render.resolution_x=1920;s.render.resolution_y=640;s.render.resolution_percentage=100
s.render.fps=24
def mat(name,h,r=.36,met=0,bump=0,glow=0):
 m=b.data.materials.new(name);m.use_nodes=True
 t=m.node_tree;bs=t.nodes.get('Principled BSDF');a=bs.inputs
 color=tuple((v/255)**2.2 for v in bytes.fromhex(h))+(1,)
 a['Base Color'].default_value=color;a['Roughness'].default_value=r;a['Metallic'].default_value=met
 if glow:a['Emission Color'].default_value=color;a['Emission Strength'].default_value=glow
 if bump:
  n=t.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=bump
  q=t.nodes.new('ShaderNodeBump');q.inputs['Strength'].default_value=.32;q.inputs['Distance'].default_value=.022
  t.links.new(n.outputs[0],q.inputs['Height']);t.links.new(q.outputs[0],a['Normal'])
 return m
gold=mat('Brass','ffbd54',.23,1,120);dark=mat('Obsidian','101327',.18);base=mat('Base','26253d',.33,1,95)
fur=mat('Velvet','30304d',.59,0,105);red=mat('Wool','bf1837',.58,0,80);pink=mat('Rose','ff7795')
milk=mat('Ivory','fff2d4',.25);white=mat('Spark','fff9e8',.12,0,0,2);cyan=mat('LED','45efff',.2,0,0,3)
blue=mat('Cobalt','185390',.25,1);teal=mat('Twill','147076',.54,0,94);skin=mat('Peach','ffa976',.45)
hair=mat('Copper','a63116',.39,0,130);leather=mat('Leather','55222b',.46,0,70)
green=mat('Jade','20947b',.29,0,75);lime=mat('Pear','aeea74',.4,0,98);violet=mat('Amethyst','813fc6',.16)
amber=mat('Honey','ff9e0e',.18);bg=mat('Stage','211e36',.62)
root=None
def finish(o,x,y,z,m):
 o.parent=root;o.location=(x,y,z)
 if m:o.data.materials.append(m)
 return o
def group(x,y,z):
 o=b.data.objects.new('Joint',None);s.collection.objects.link(o);return finish(o,x,y,z,None)
def ball(x,y,z,a,c,d,m,rot=0):
 b.ops.mesh.primitive_uv_sphere_add(segments=36,ring_count=24)
 o=finish(b.context.object,x,y,z,m);o.scale=(a,c,d);o.rotation_euler.y=rot
 for f in o.data.polygons:f.use_smooth=True
 return o
def solid(x,y,z,a,c,d,m,r=.03,cyl=False):
 if cyl:b.ops.mesh.primitive_cylinder_add(vertices=80,radius=a,depth=d)
 else:
  b.ops.mesh.primitive_cube_add(size=1)
  o=b.context.object
  for v in o.data.vertices:v.co.x*=a;v.co.y*=c;v.co.z*=d
 o=finish(b.context.object,x,y,z,m)
 q=o.modifiers.new('Soft','BEVEL');q.width=r;q.segments=6
 o.modifiers.new('Normals','WEIGHTED_NORMAL')
 return o
def line(points,w,m):
 cu=b.data.curves.new('Trim','CURVE');cu.dimensions='3D';cu.bevel_depth=w;cu.bevel_resolution=4;cu.use_fill_caps=True
 sp=cu.splines.new('BEZIER');sp.bezier_points.add(len(points)-1)
 for pt,co in zip(sp.bezier_points,points):pt.co=co;pt.handle_left_type=pt.handle_right_type='AUTO'
 o=b.data.objects.new('Trim',cu);s.collection.objects.link(o);return finish(o,0,0,0,m)
def jewel(x,y,z,r,m):
 ball(x,y,z,r,.055,r,gold);ball(x,y-.045,z,r*.73,.045,r*.73,m)
def eyes(x,y,z,r,m):
 for j in [-1,1]:
  u=x*j
  ball(u,y,z,r,.09,r*1.14,dark);ball(u,y-.049,z,r*.84,.065,r,m)
  ball(u,y-.088,z+.01,r*.6,.05,r*.84,dark)
  ball(u-r*.29,y-.136,z+r*.46,r*.2,.014,r*.2,white)
  ball(u+r*.35,y-.124,z-r*.38,r*.09,.015,r*.09,white)
def move(o,attr,index,v,amp,phase=0):
 for f in range(1,99,4):
  getattr(o,attr)[index]=v+amp*sin((f-1)*pi/48+phase);o.keyframe_insert(attr,index=index,frame=f)
def head(z):
 global root
 root=group(0,0,z);move(root,'rotation_euler',1,0,.085,i*2);move(root,'rotation_euler',2,0,.27,i*1.6);move(root,'location',2,z,.033,i)
solid(0,0,-.13,200,200,.25,bg)
for i,x in enumerate([-4.5,-1.5,1.5,4.5]):
 root=None;root=group(x,0,0)
 accent=[red,teal,cyan,green][i]
 for z,r,d,m in [(.08,1.23,.16,base),(.17,1.21,.045,gold),(.23,1.18,.095,base),(.283,1.08,.024,accent),(.3,1.045,.025,base)]:solid(0,0,z,r,r,d,m,.012,True)
 for j in range(-5,6):ball(1.19*sin(j*.144),-1.19*cos(j*.144),.102,.021,.021,.021,gold)
 jewel(0,-1.22,.132,.115,accent)
 root=group(0,0,.31)
 if i>=2:move(root,'location',2,.49,.108,i)
 body=root
 if i==0:
  ball(0,0,.57,.55,.44,.59,fur)
  tail=group(.35,.14,.18);root=tail
  line([(0,0,0),(.55,0,.1),(.69,0,.66),(.52,0,.78)],.113,fur);ball(.52,0,.78,.114,.115,.115,fur)
  move(tail,'rotation_euler',0,0,.38)
  root=body
  for j in [-1,1]:
   ball(j*.27,-.28,.43,.17,.19,.39,fur);ball(j*.27,-.4,.135,.21,.235,.145,fur)
   for u in [-1,0,1]:ball(j*.27+u*.087,-.606,.12,.026,.014,.035,gold)
  for z in [.86,.98]:ball(0,0,z,.635,.54,.149,red)
  ball(-.46,-.45,.61,.14,.09,.35,red,.37);jewel(0,-.548,.865,.144,amber)
  head(1.65)
  for j in [-1,1]:
   b.ops.mesh.primitive_cone_add(vertices=3,radius1=.46,radius2=.054,depth=.78,rotation=(0,j*.25,0))
   o=finish(b.context.object,j*.52,0,.53,fur);q=o.modifiers.new('Round','BEVEL');q.width=.072;q.segments=5
   ball(j*.59,-.174,.55,.125,.066,.266,pink,j*.25)
  ball(0,0,0,.876,.704,.714,fur)
  eyes(.345,-.635,.015,.202,amber)
  for j in [-1,1]:
   ball(j*.103,-.689,-.196,.135,.063,.095,fur)
   for n in range(3):line([(j*.39,-.63,-.18-n*.05),(j*.69,-.57,-.15-n*.086),(j*.978,-.46,-.106-n*.144)],.008,milk)
  ball(0,-.764,-.138,.074,.043,.046,pink)
  solid(0,0,.714,.344,.344,.159,gold,.025,True)
  for n in range(7):
   u=n*pi*2/7
   b.ops.mesh.primitive_cone_add(vertices=16,radius1=.122,radius2=.025,depth=.23)
   finish(b.context.object,.255*sin(u),-.255*cos(u),.894,gold);ball(.255*sin(u),-.255*cos(u),1.01,.043,.043,.043,gold)
  jewel(0,-.344,.77,.077,red)
 if i==1:
  for j in [-1,1]:
   ball(j*.218,0,.375,.16,.157,.28,leather);ball(j*.218,-.103,.157,.212,.294,.16,leather)
   solid(j*.218,-.09,.066,.414,.55,.106,base,.048)
   ball(j*.218,0,.32,.178,.168,.054,gold)
   ball(j*.417,0,.813,.168,.213,.334,teal,-j*.33)
   ball(j*.52,-.107,.584,.133,.149,.161,skin)
  ball(0,0,.795,.442,.341,.484,teal)
  ball(0,0,.653,.451,.352,.098,leather);solid(0,-.35,.645,.21,.055,.142,gold,.022)
  for j in [-1,1]:
   for z in [.785,.92]:ball(.126*j,-.33,z,.042,.04,.042,gold)
  ball(0,0,1.099,.5,.422,.14,red);jewel(0,-.415,1.043,.1,cyan)
  head(1.724)
  ball(0,.155,0,.78,.611,.774,hair);ball(0,-.11,0,.667,.604,.624,skin)
  for j in [-1,1]:
   for n in range(3):ball(j*(.62+n*.04),.06+n*.11,-.25,.165,.226,.551-n*.04,hair,-j*.157)
   ball(j*.57,-.324,.085,.132,.166,.445,hair,-j*.2)
   ball(j*.598,-.33,-.243,.058,.057,.091,gold)
   ball(j*.401,-.525,-.2,.092,.016,.042,pink)
   for n in range(3):ball(j*(.32+n*.053),-.612+n*.024,-.137+.013*(n%2),.012,.012,.012,leather)
   line([(j*.16,-.685,.125),(j*.28,-.652,.161),(j*.376,-.6,.133)],.024,leather)
  eyes(.262,-.651,-.046,.123,teal)
  ball(0,-.717,-.178,.049,.036,.042,skin)
  line([(-.093,-.657,-.267),(0,-.65,-.296),(.093,-.657,-.267)],.014,leather)
  for n in range(4):ball(-.39+n*.174,-.545,.369+.026*n,.145,.178,.318,hair,.92)
  ball(0,0,.577,.855,.741,.337,milk)
  solid(0,0,.515,.772,.772,.164,teal,.03,True)
  ball(0,-.538,.418,.628,.47,.074,leather);ball(0,-.563,.404,.622,.471,.035,gold)
  jewel(0,-.753,.59,.145,teal)
  for j in [-1,1]:ball(j*.196,-.747,.592,.122,.033,.043,gold,j*-.36)
 if i==2:
  solid(0,0,.709,.982,.735,.871,milk,.235)
  jewel(0,-.373,.73,.248,blue);jewel(0,-.464,.73,.139,cyan)
  for j in [-1,1]:
   root=body
   solid(j*.275,0,.215,.39,.57,.336,blue,.134)
   solid(j*.275,-.068,.154,.405,.573,.175,milk,.082)
   solid(j*.275,-.068,.062,.315,.409,.05,cyan,.02)
   root=body;root=group(j*.59,0,.963);move(root,'rotation_euler',1,-j*.25,.294,j)
   ball(0,0,0,.196,.208,.199,blue);solid(0,0,-.273,.327,.42,.52,milk,.147)
   solid(0,0,-.43,.347,.42,.077,gold,.036);ball(0,0,-.552,.158,.165,.165,base)
  root=body;head(1.694)
  solid(0,0,0,1.79,1.295,1.266,milk,.371)
  solid(0,-.47,-.031,1.637,.486,.963,blue,.233)
  solid(0,-.539,-.03,1.515,.449,.844,dark,.217)
  for j in [-1,1]:
   solid(j*.309,-.769,.021,.145,.075,.357,cyan,.037)
   ball(j*.883,0,0,.142,.329,.326,gold);ball(j*.98,0,0,.109,.25,.249,blue)
   for n in range(3):solid(j*(.427+n*.064),-.754,-.17,.028,.031,.086,cyan,.012)
  line([(-.106,-.767,-.127),(0,-.773,-.191),(.106,-.767,-.127)],.021,cyan)
  solid(0,0,.731,.036,.036,.24,gold,.01,True);ball(0,0,.852,.094,.094,.094,cyan)
  b.ops.mesh.primitive_torus_add(major_radius=.535,minor_radius=.026);finish(b.context.object,0,0,.817,gold)
  orb=group(0,0,.817);root=orb;ball(.535,0,0,.076,.076,.076,cyan)
  for f in [1,97]:orb.rotation_euler.z=(f-1)*pi/48;orb.keyframe_insert('rotation_euler',frame=f)
 if i==3:
  for j in [-1,1]:
   root=body;root=group(j*.309,.152,.935)
   move(root,'rotation_euler',2,0,.624,j*pi/2)
   for z,rot,h in [(.157,.86,.686),(-.27,1.994,.553)]:
    ball(j*.417,0,z,.259,.101,h,green,j*rot);ball(j*.417,-.05,z,.206,.076,h*.884,lime,j*rot)
    ball(j*.419,-.124,z,.033,.02,h*.62,gold,j*rot)
  root=body
  ball(0,0,.655,.437,.341,.566,green)
  for n in range(-2,3):ball(n*.139,-.277+.045*n*n,.455,.148,.091,.347,lime,-n*.231)
  jewel(0,-.353,.761,.155,violet)
  head(1.527)
  for j in [-1,1]:
   ball(j*.701,0,.186,.172,.14,.437,green,j*.812)
   ball(j*.748,-.079,.21,.086,.088,.311,lime,j*.812)
   line([(j*.431,0,.426),(j*.612,0,.686),(j*.716,0,.946)],.044,gold)
   ball(j*.716,0,.946,.075,.075,.075,amber)
  ball(0,0,0,.767,.578,.671,green)
  ball(0,-.271,-.066,.666,.427,.51,milk)
  eyes(.273,-.641,-.077,.149,violet)
  for j in [-1,1]:
   ball(j*.403,-.549,-.246,.081,.025,.045,pink)
   ball(j*.23,0,.719,.165,.118,.42,lime,j*.665)
  line([(-.053,-.662,-.248),(0,-.663,-.279),(.053,-.662,-.248)],.018,leather)
  for n in range(6):
   u=n*pi/3;ball(.186*sin(u),-.502,.496+.186*cos(u),.123,.102,.195,pink,u)
  jewel(0,-.602,.496,.141,amber)
def aim(o,pt):o.rotation_euler=(Vector(pt)-o.location).to_track_quat('-Z','Y').to_euler()
for loc,power,size,color in [((-4,-5,7),1150,5,(1,.81,.65)),((5,-4,5),770,4,(.56,.74,1)),((0,3,5),1600,5,(.96,.53,1))]:
 b.ops.object.light_add(type='AREA',location=loc);o=b.context.object;o.data.energy=power;o.data.size=size;o.data.color=color;aim(o,(0,0,1))
b.ops.object.camera_add(location=(0,-23,6.4));o=b.context.object;aim(o,(0,0,1.57));o.data.type='ORTHO';o.data.ortho_scale=12.46;s.camera=o
s.frame_end=96;s.frame_set(1)
s.render.filepath='//frames/f'
b.context.preferences.filepaths.save_version=0;b.ops.wm.save_as_mainfile(filepath=os.path.abspath('Collection.blend'))
s.render.filepath=os.path.abspath('preview.png')
b.ops.render.render(write_still=True)

s.render.filepath=os.path.join(os.environ['TEMP'],'nev3frames','f')
s.cycles.samples=8
b.ops.render.render(animation=True)
