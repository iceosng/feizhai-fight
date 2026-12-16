"""Xiaoman, made in Blender from the owner's character sheet. No source image is embedded.

blender -b -t 6 -P scripts/blender/create_xiaoman.py -- public/models/blender-xiaoman.glb ../blender-xiaoman-build
Optional --render adds neutral three-quarter and side turntable frames. Author coordinates
are in game units (+Y up, +Z front); the glTF exporter converts Blender back to those axes.
"""
import bpy, math, sys
from pathlib import Path
from mathutils import Vector
from math import pi, sin, cos, sqrt, exp

args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
out=Path(args[0] if args else 'public/models/blender-xiaoman.glb').resolve()
work=Path(args[1] if len(args)>1 else '../blender-xiaoman-build').resolve()
out.parent.mkdir(parents=True,exist_ok=True); work.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

def B(pt): return (pt[0],-pt[2],pt[1])
def lin(n): return n/12.92 if n<=.04045 else ((n+.055)/1.055)**2.4
def color(code): return tuple(lin(int(code[i:i+2],16)/255) for i in (0,2,4))
def mat(name,code,rough=.54,coat=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color(code),1)
    p.inputs['Roughness'].default_value=rough
    p.inputs['Coat Weight'].default_value=coat
    m.diffuse_color=(*color(code),1)
    return m

peach=mat('Warm porcelain skin','F8BD9D',.62)
ear=mat('Warm ear detail','E99782',.65)
hair=mat('Salmon silk','E48980',.58)
hdeep=mat('Coral strands','CC746D',.58)
hlite=mat('Peach strands','F3A596',.62)
hshine=mat('Hairline reflected light','F8BC9F',.66)
ink=mat('Soft cocoa eyeliner','492C29',.64)
brow=mat('Chestnut brow','985B48',.66)
sclera=mat('Warm ivory sclera','FFF6E9',.58)
irismat=mat('Amber iris','A65A2D',.45)
irisdark=mat('Chocolate pupil','2F1D21',.40)
eyehi=mat('Natural catchlight','FFFAEC',.70)
lip=mat('Rose mouth contour','A44649',.63)
mouth=mat('Warm mouth inside','632D33',.67)
tongue=mat('Muted smile shade','D77876',.62)
tooth=mat('Smile highlight','FFF2DB',.62)
dress=mat('Rose satin bodice','F4B6C4',.71)
drape=mat('Pink pleated skirt','F3B4C2',.70)
under=mat('Rose second ruffle','DE8EA6',.71)
white=mat('Warm ivory lace','FFF0E7',.81)
bowmat=mat('Rose ribbon','DB749A',.56)
bowsheen=mat('Ribbon tucks','EF9CB6',.60)
pearls=mat('Pearl','FFF3E7',.43,.05)
petals=mat('Daisy embroidered petals','FFF3E9',.72)
centers=mat('Daisy embroidered centres','F7C98E',.74)

def empty(name,pt=(0,0,0),parent=None):
    o=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(o)
    o.parent=parent;o.location=B(pt)
    return o
HEAD=empty('HEAD');OUT=empty('OUTFIT')

def obj(name,points,polys,material,parent):
    m=bpy.data.meshes.new(name);m.from_pydata(list(map(B,points)),[],polys);m.update()
    o=bpy.data.objects.new(name,m);bpy.context.collection.objects.link(o);o.parent=parent
    o.data.materials.append(material)
    for f in m.polygons:f.use_smooth=True
    return o

def solid(o,t=.012):
    a=o.modifiers.new('Finished edge','SOLIDIFY');a.thickness=t;a.use_quality_normals=True
    return o

def ov(name,parent,ct,sz,material,quality=(20,12)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=quality[0],ring_count=quality[1])
    o=bpy.context.object;o.name=name;o.parent=parent;o.location=B(ct);o.scale=(sz[0],sz[2],sz[1])
    o.data.materials.append(material)
    for p in o.data.polygons:p.use_smooth=True
    return o

def colinterp(prof,v):
    for a,b in zip(prof,prof[1:]):
        if v<=b[0]:
            k=max(0,min(1,(v-a[0])/(b[0]-a[0])))
            return [p+(q-p)*k for p,q in zip(a[1:],b[1:])]
    return prof[-1][1:]

def profile(prof,y):
    # Catmull interpolation with interval-scaled slopes gives smooth cheek/chin highlights.
    for i,(a,b) in enumerate(zip(prof,prof[1:])):
        if y<=b[0]:
            a0=prof[max(0,i-1)];b1=prof[min(len(prof)-1,i+2)];d=b[0]-a[0]
            t=max(0,min(1,(y-a[0])/d));tt=t*t;ttt=t*tt
            return [(2*ttt-3*tt+1)*p+(ttt-2*tt+t)*(q-l)*d/(b[0]-a0[0])+(-2*ttt+3*tt)*q+(ttt-tt)*(r-p)*d/(b1[0]-a[0]) for l,p,q,r in zip(a0[1:],a[1:],b[1:],b1[1:])]
    return prof[-1][1:]

def ring_surface(name,parent,lo,hi,count,rings,material,fn,cap=False):
    pts=[]
    for j in range(rings+1):
        p=lo+(hi-lo)*j/rings
        for i in range(count):pts.append(fn(p,2*pi*i/count))
    fs=[]
    for j in range(rings):
        for i in range(count):
            a=j*count+i;b=j*count+(i+1)%count
            fs.append((a,b,b+count,a+count))
    if cap:
        fs.append(tuple(range(count-1,-1,-1)));fs.append(tuple(range(rings*count,(rings+1)*count)))
    return obj(name,pts,fs,material,parent),pts

def curve(name,parent,ps,r,material):
    # Bézier for predictable continuous silhouettes rather than overlapping balls.
    cu=bpy.data.curves.new(name,'CURVE');cu.dimensions='3D';cu.resolution_u=4
    cu.bevel_depth=r;cu.bevel_resolution=1;cu.use_fill_caps=True
    sp=cu.splines.new('BEZIER');sp.bezier_points.add(len(ps)-1)
    for v,pt in zip(sp.bezier_points,ps):
        v.co=B(pt[:3]);v.handle_left_type=v.handle_right_type='AUTO'
        if len(pt)>3:v.radius=pt[3]
    ob=bpy.data.objects.new(name,cu);bpy.context.collection.objects.link(ob)
    ob.parent=parent;cu.materials.append(material)
    return ob

faceprof=[
(-.451,.006,.019,.034),(-.429,.178,.158,.044),(-.375,.316,.256,.057),
(-.283,.432,.326,.066),(-.155,.489,.373,.064),(-.012,.504,.384,.057),
(.142,.485,.376,.046),(.282,.418,.342,.019),(.397,.296,.267,-.012),
(.484,.146,.156,-.048),(.519,.007,.012,-.058)]
expo=.86

def facial(x,y):
    w,d,c=profile(faceprof,y); w=max(.008,w)
    cosval=sqrt(max(0,1-(min(.999,abs(x)/w))**(2/expo)))
    z=c+d*cosval**expo
    # The nose and cheeks belong to the same sculpted surface.
    z+=.046*exp(-(x/.068)**2-((y+.076)/.053)**2)
    z+=.015*exp(-((abs(x)-.275)/.108)**2-((y+.145)/.092)**2)
    return z

def facept(y,a):
    w,d,c=profile(faceprof,y)
    x=max(.002,w)*math.copysign(abs(sin(a))**expo,sin(a))
    if cos(a)>0:z=facial(x,y)
    else:z=c-max(.002,d)*abs(cos(a))**expo
    return (x,y,z)

face,pts=ring_surface('Continuous sculpted face',HEAD,-.451,.519,64,45,peach,facept,True)
c=face.data.color_attributes.new(name='COLOR_0',type='FLOAT_COLOR',domain='POINT')
base=color('F8BD9D');blush=color('E98578');shadow=color('D88C73');tip=color('FFCFAB')
for i,(x,y,z) in enumerate(pts):
    front=max(0,min(1,z/.35))
    w=front*.48*exp(-((abs(x)-.275)/.116)**2-((y+.13)/.092)**2)
    w+=front*.16*exp(-(x/.078)**2-((y+.074)/.054)**2)
    a=.20*exp(-((y+.40)/.11)**2)
    t=front*.19*exp(-(x/.30)**2-((y-.11)/.27)**2)
    cc=[bu*(1-w-a-t)+bl*w+sh*a+ti*t for bu,bl,sh,ti in zip(base,blush,shadow,tip)]
    c.data[i].color=(*cc,1)
nodes=peach.node_tree.nodes
vc=nodes.new('ShaderNodeVertexColor');vc.layer_name='COLOR_0'
# Separate material because the neck and ears use uniform skin and no face attribute.
face_mat=peach.copy();face_mat.name='Skin with painterly vertex tints'
face.data.materials[0]=face_mat
n=face_mat.node_tree.nodes;vc=n.get('Color Attribute')
face_mat.node_tree.links.new(vc.outputs['Color'],n.get('Principled BSDF').inputs['Base Color'])

for s in (-1,1):
    ob=ov('Rounded external ear',HEAD,(s*.469,-.078,.022),(.112,.152,.114),peach)
    ob.rotation_euler[2]=-.22*s
    ov('Ear fold',HEAD,(s*.522,-.075,.112),(.054,.076,.017),ear)
    ov('Pearl stud',HEAD,(s*.523,-.175,.132),(.025,.025,.017),pearls)

def ovalpatch(name,pg,x,y,rx,ry,z,material):
    return ov(name,pg,(x,y,z),(rx,ry,.014),material)
for s,name in ((-1,'EYE_L'),(1,'EYE_R')):
    ex=s*.177;ey=.023;ez=facial(ex,ey)+.014
    eye=empty(name,(ex,ey,ez),HEAD)
    eye.rotation_euler[2]=-s*.17
    ov('Eye whites',eye,(0,-.010,-.006),(.111,.118,.037),sclera)
    # Three concentric layers are very shallow to keep the eye from bulging.
    ovalpatch('Iris amber',eye, -s*.006,-.023,.068,.092,.027,irismat)
    ovalpatch('Iris shadow',eye,-s*.006,.003,.058,.071,.035,irisdark)
    ov('Honey bounce light',eye,(.007,-.071,.044),(.024,.016,.005),mat('Iris bounce '+name,'DF8E43',.51))
    ov('Window reflected in eye',eye,(-.022,.041,.051),(.015,.015,.005),eyehi)
    ov('Small eye glint',eye,(.026,-.044,.051),(.006,.006,.004),eyehi)
    lid=[(-.107,-.009,.016,.40),(-.083,.054,.031,1.05),(-.045,.089,.032,1.18),(.009,.095,.030,1.20),(.058,.078,.028,1.13),(.091,.041,.026,.88),(.105,.006,.020,.4)]
    curve('Soft eyelid line',eye,lid,.010,ink)
    for k in range(3):
        x=s*(.073+.013*k);y=.073-.013*k
        curve('Tiny swept lash',eye,[(x,y,.030,1),(x+s*.020,y+.015,.027,.66),(x+s*.029,y+.028,.021,.05)],.008,ink)
    bpy0=.196; coords=[]
    for k,dy in enumerate((-.005,.013,.018,.003,-.009)):
        x=ex+s*(-.087+k*.036);y=bpy0+dy-.013*s
        coords.append((x,y,facial(x,y)+.009,[.45,1,1,.81,.22][k]))
    curve('Warm brow arc',HEAD,coords,.014,brow)

def patch(name,parent,coords,z_func,m):
    # Conforming decal with an interior centre so broad shapes follow the facial radius.
    center=(sum(x for x,y in coords)/len(coords),sum(y for x,y in coords)/len(coords))
    pts=[(center[0],center[1],z_func(*center))]
    pts.extend((x,y,z_func(x,y)) for x,y in coords)
    positive=sum(x*w-z*y for (x,y),(z,w) in zip(coords,coords[1:]+coords[:1]))>=0
    pol=[(0,i+1,((i+1)%len(coords))+1)[::1 if positive else -1] for i in range(len(coords))]
    return obj(name,pts,pol,m,parent)
lip_y=-.219
def smileshape(w,h,off=0):
    coords=[]
    for i in range(17):
        x=w*(-1+2*i/16);y=lip_y+off+.013*(x/w)**2
        coords.append((x,y))
    for i in range(1,17):
        x=w*(1-2*i/16);y=lip_y+off+.013*(x/w)**2-h*max(0,1-(x/w)**2)**.78
        coords.append((x,y))
    return coords
patch('Natural lip line',HEAD,smileshape(.103,.096),lambda x,y:facial(x,y)+.009,lip)
patch('Open smile',HEAD,smileshape(.092,.081,-.006),lambda x,y:facial(x,y)+.011,mouth)
mesh=patch('Smile upper enamel',HEAD,smileshape(.075,.023,-.009),lambda x,y:facial(x,y)+.014,tooth)
coords=[(.049*cos(i*pi/12),-.277+.022*sin(i*pi/12)) for i in range(24)]
patch('Warm inner smile',HEAD,coords,lambda x,y:facial(x,y)+.014,tongue)

# Sculpted scalp, wider at the rear. Front hairline curves around forehead and sideburns.
def capface(v,a):
    # angle from front, lat from crown (0) to hair boundary (1)
    front=max(0,cos(a));back=max(0,-cos(a))
    maxphi=1.52-.31*front**4+.57*back+.10*sin(a*3+.2)
    phi=.006+(maxphi-.006)*v
    x=.545*sin(phi)*sin(a)
    y=.092+.492*cos(phi)+.035*sin(a)*v
    z=-.029+(.424+.055*back)*sin(phi)*cos(a)
    return x,y,z
ring_surface('Continuous coral head of hair',HEAD,0,1,54,28,hair,capface,True)

# Swept continuous locks constructed around a spatial Catmull curve.
def cat(a,b,c,d,t):
    return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)
def lock(name,pg,path,material,flute=.11):
    ns=14;rows=(len(path)-1)*6+1;pts=[];pf=[]
    for j in range(rows):
        i=min(j//6,len(path)-2);t=j/6-i
        a,b,c,d=[path[n] for n in (max(0,i-1),i,i+1,min(i+2,len(path)-1))]
        p=[cat(q,w,e,r,t) for q,w,e,r in zip(a,b,c,d)]
        t0=Vector([.5*((-q+e)+2*(2*q-5*w+4*e-r)*t+3*(-q+3*w-3*e+r)*t*t)
                   for q,w,e,r in zip(a[:3],b[:3],c[:3],d[:3])]);t0.normalize()
        width=t0.cross(Vector((0,0,1)))
        if width.length<.06:width=t0.cross(Vector((1,0,0)))
        width.normalize(); depth=width.cross(t0);depth.normalize()
        for k in range(ns):
            th=2*pi*k/ns
            q=Vector(p[:3])+width*(sin(th)*max(.001,p[3]))+depth*(cos(th)*max(.001,p[4])*(1+flute*cos(th*4)))
            pts.append(tuple(q))
    for j in range(rows-1):
        for a in range(ns):
            i=j*ns+a;b=j*ns+(a+1)%ns;pf.append((i,b,b+ns,i+ns))
    pf.extend([tuple(range(ns-1,-1,-1)),tuple(range((rows-1)*ns,rows*ns))])
    return obj(name,pts,pf,material,pg)

# Silhouette carries the side part and flattens the bang locks against the scalp.
locks=[
([(-.09,.557,.095,.058,.049),(-.285,.457,.261,.135,.066),(-.422,.338,.342,.111,.048),(-.495,.186,.316,.054,.024),(-.491,.102,.269,.004,.005)],hlite),
([(-.078,.568,.106,.055,.037),(-.155,.476,.353,.135,.062),(-.203,.340,.408,.122,.049),(-.253,.254,.413,.059,.024),(-.307,.225,.370,.005,.004)],hair),
([(-.057,.567,.134,.065,.049),(-.055,.472,.350,.120,.057),(-.058,.345,.414,.115,.059),(.009,.266,.417,.062,.033),(.076,.253,.388,.002,.003)],hlite),
([(-.014,.567,.132,.068,.041),(.145,.495,.297,.145,.058),(.226,.356,.404,.158,.061),(.319,.246,.390,.106,.037),(.442,.216,.309,.036,.021),(.484,.237,.244,.002,.003)],hair),
([(.092,.537,.105,.054,.040),(.251,.452,.283,.135,.054),(.342,.309,.324,.115,.044),(.452,.225,.282,.052,.025),(.493,.124,.206,.007,.004)],hdeep)
]
for i,(p,m) in enumerate(locks):lock('Soft fringe %02d'%i,HEAD,p,m)
for s in (-1,1):
    for i in range(2):
        x=s*(.459+i*.039)
        lock('Face-framing curl',HEAD,[(x,.261,.239,.052,.043),(x+s*.042,.009,.202,.068,.053),(x+s*.056,-.205,.123,.057,.038),(x+s*.032,-.331,.129,.032,.026),(x-s*.039,-.349,.14,.002,.004)],hair if i else hlite)

TAIL=empty('PONYTAIL',(0,0,0),HEAD)
tails=[
([(.299,.455,-.253,.120,.094),(.422,.616,-.299,.178,.155),(.572,.508,-.363,.196,.159),(.654,.251,-.363,.192,.136),(.714,.007,-.309,.150,.116),(.695,-.224,-.239,.129,.085),(.568,-.332,-.154,.037,.041),(.505,-.284,-.144,.004,.005)],hair),
([(.304,.469,-.232,.066,.054),(.406,.625,-.265,.112,.078),(.523,.533,-.264,.133,.091),(.598,.305,-.247,.114,.078),(.648,.077,-.200,.092,.061),(.736,-.019,-.145,.073,.051),(.771,.077,-.103,.004,.006)],hlite),
([(.357,.504,-.273,.082,.049),(.479,.615,-.324,.122,.082),(.618,.502,-.397,.126,.094),(.702,.292,-.395,.116,.078),(.763,.034,-.329,.106,.064),(.808,-.140,-.253,.074,.053),(.742,-.254,-.201,.007,.008)],hdeep)]
for i,(p,m) in enumerate(tails):lock('Sweeping ponytail ribbon %d'%i,TAIL,p,m)

def ribbon_bow(name,parent,origin,w,h,depth):
    group=empty(name,origin,parent)
    for side in [-1,1]:
        pts=[];fs=[];nx=6;ny=6
        for j in range(ny):
            v=-1+2*j/(ny-1)
            for i in range(nx):
                u=i/(nx-1)
                # Soft silk bow widens away from knot before rounding back in.
                x=side*(.012+w*u*(1-.10*v*v))
                y=h*(.26+.77*sin(pi*u*.60))*v + .017*sin(u*pi)
                z=depth*(.45*sin(pi*u)+.26*cos(v*2*pi)+.45*u)
                pts.append((x,y,z))
                if j<ny-1 and i<nx-1:
                    k=j*nx+i;fs.append((k,k+1,k+nx+1,k+nx))
        o=obj('Folded silk wing',pts,fs,bowmat,group)
        solid(o,depth*.35)
        sub=o.modifiers.new('Ribbon smoothing','SUBSURF');sub.levels=1
        curve('Bow fold',group,[(side*.014,0,.01),(side*w*.37,.007,depth*.33),(side*w*.65,.002,depth*.45)],depth*.12,bowsheen)
    ov('Soft fabric knot',group,(0,0,depth*.52),(w*.24,h*.36,depth*.55),bowsheen)
    return group
b=ribbon_bow('Ponytail bow',HEAD,(.348,.480,-.070),.146,.092,.049)
b.rotation_euler[1]=.26;b.rotation_euler[2]=-.38
b=ribbon_bow('Small temple bow',HEAD,(.347,.302,.352),.074,.050,.028)
b.rotation_euler[2]=-.22

# One continuous bodice/skirt volume with soft gathered folds. Mesh local to torso.
bodyprof=[
(.553,.682,.431,.034),(.589,.700,.447,.038),(.660,.665,.423,.032),(.771,.610,.402,.030),
(.902,.539,.355,.023),(1.007,.461,.308,.017),(1.107,.394,.270,.012),(1.191,.442,.287,.007),
(1.305,.467,.306,.001),(1.425,.456,.253,-.006),(1.548,.332,.192,-.012),(1.604,.209,.151,-.019)]
def dress_pt(y,a):
    w,d,z=profile(bodyprof,y)
    g=max(0,min(1,(1.18-y)/.57))
    fold=(.027*sin(11*a+8*y)+.011*cos(17*a-y*5))*g**.70
    return ((w+fold)*sin(a),y+(g**4)*(.022*cos(7*a)+.012*sin(10*a)),z+(d+fold*.8)*cos(a))
o,_=ring_surface('One flowing dress silhouette',OUT,.553,1.604,72,30,dress,dress_pt)
solid(o,.012)
# The lower layer and upper scallops follow the same fold phase, even in the back.
def ruf_pt(v,a):
    x,y,z=dress_pt(.565,a); p=1+.07*(1-v)+.025*sin(11*a)*sin(v*pi)
    return x*p,y-.084*(1-v)+.014*cos(15*a)*(1-v),z*p
o,_=ring_surface('Layered ruffled underskirt',OUT,0,1,72,8,under,ruf_pt);solid(o,.011)
hem=[]
for i in range(49):
    a=i*2*pi/48;x,y,z=dress_pt(.65,a);hem.append((x*1.008,y-.011+.010*cos(20*a),z*1.018))
curve('Wavy ivory skirt embroidery',OUT,hem,.012,white)
waist=[]
for i in range(49):
    a=i*2*pi/48;x,y,z=dress_pt(1.118,a);waist.append((x*1.013,y,z*1.013))
curve('Sewn gathered waistline',OUT,waist,.008,bowsheen)

for s in (-1,1):
    ob=ov('Soft puff shoulder',OUT,(s*.402,1.396,.006),(.158,.164,.195),dress)
    ob.rotation_euler[1]=s*.46

def collar_patch(s):
    xy=[(.016,1.544),(.095,1.586),(.205,1.573),(.307,1.514),(.319,1.472),(.251,1.415),(.161,1.395),(.065,1.431),(.016,1.501)]
    def dz(x,y):
        w,d,z=profile(bodyprof,y);return z+d*sqrt(max(.05,1-(abs(x)/w)**2))+.020
    p=patch('Off-white Peter Pan collar',OUT,[(s*x,y) for x,y in xy],dz,white);solid(p,.019)
    curve('Collar scallop seam',OUT,[(s*x,y-.003,dz(x,y)+.009) for x,y in xy[3:]],.009,pearls)
for s in (-1,1):collar_patch(s)
b=ribbon_bow('Chest silk bow',OUT,(0,1.382,.287),.164,.074,.044)
for s in (-1,1):
    pts=[(s*.012,1.370,.333),(s*.062,1.376,.329),(s*.115,1.211,.298),(s*.071,1.225,.309),(s*.050,1.199,.297)]
    solid(obj('Soft chest bow tail',pts,[(0,1,2,3,4)],bowmat,OUT),.010)

for a in [-2.67,-1.72,-.97,-.58,-.20,.23,.65,1.08,1.82,2.70]:
    x,y,z=dress_pt(.716+.018*sin(a*7),a)
    flower=empty('Stitched daisy',(x*1.01,y,z*1.025),OUT)
    flower.rotation_euler[2]=-a
    for i in range(5):
        angle=2*pi*i/5
        p=ov('Daisy petal',flower,(.017*cos(angle),.017*sin(angle),.008),(.014,.010,.004),petals,(10,6))
        p.rotation_euler[1]=-angle
    ov('Daisy centre',flower,(0,0,.013),(.009,.009,.005),centers,(10,6))

# Editable authoring mesh/curves retained; export scene groups have batched
# static surfaces while retaining custom eyes and ponytail nodes.
scene=bpy.context.scene
HEAD.location=B((0,1.965,.065))  # assembled in the editable source; runtime needs a separate zero-based head socket
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(work/'小满.blend'))
HEAD.location=(0,0,0)
bpy.context.view_layer.update()
for o in bpy.context.view_layer.objects:o.select_set(True)
bpy.context.view_layer.objects.active=face
bpy.ops.object.convert(target='MESH')
for o in list(bpy.context.view_layer.objects):
    if o.type=='EMPTY' and o not in (HEAD,OUT,TAIL) and not o.name.startswith('EYE_'):
        for part in tuple(o.children):
            stable=part.matrix_world.copy()
            part.parent=o.parent
            part.matrix_world=stable
        if not o.children:
            bpy.data.objects.remove(o,do_unlink=True)
bpy.context.view_layer.update()
by_mat={}
for o in bpy.context.view_layer.objects:
    if o.type=='MESH' and len(o.data.materials)==1 and not o.data.color_attributes:
        by_mat.setdefault((o.parent,o.data.materials[0]),[]).append(o)
for (parent,material),meshes in by_mat.items():
    if len(meshes)<=1:continue
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:o.select_set(True)
    bpy.context.view_layer.objects.active=meshes[0]
    bpy.ops.object.join()
    bpy.context.object.name=material.name
for o in bpy.context.view_layer.objects:o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_texcoords=False)

if '--render' in args:
    def aim(o,pt):o.rotation_euler=(Vector(B(pt))-o.location).to_track_quat('-Z','Y').to_euler()
    head_origin=(0,1.965,.065);HEAD.location=B(head_origin)
    # Tailored bust presentation: the isolated GLB intentionally omits game joints and limbs.
    ov('Display neck',OUT,(0,1.635,0),(.147,.20,.131),peach)
    floor_mat=mat('Warm paper studio','F9DED6',.86)
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,.43))
    bpy.context.object.data.materials.append(floor_mat)
    def area(name,loc,power,c,size):
        d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=c
        o=bpy.data.objects.new(name,d);scene.collection.objects.link(o);o.location=B(loc);aim(o,(0,1.58,0))
    area('Large portrait softbox',(-2.1,4.0,3.5),320,(1,.87,.80),4.2)
    area('Quiet peach fill',(3,2.9,2.2),155,(1,.91,.96),3.5)
    area('Coral edge light',(1.3,3.3,-1.9),250,(1,.87,.83),2.7)
    world=bpy.data.worlds.new('Warm paper environment');world.use_nodes=True
    world.node_tree.nodes['Background'].inputs['Color'].default_value=(.37,.29,.28,1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value=.44;scene.world=world
    cam=bpy.data.cameras.new('Portrait Camera');cam.type='ORTHO';cam.ortho_scale=2.63
    camera=bpy.data.objects.new('Portrait Camera',cam);scene.collection.objects.link(camera);scene.camera=camera
    scene.render.engine='CYCLES';scene.cycles.samples=28;scene.cycles.use_denoising=False
    scene.render.resolution_x=630;scene.render.resolution_y=710;scene.render.resolution_percentage=100
    scene.view_settings.view_transform='AgX'
    for label,position in [('正面',(0,1.72,6.0)),('侧前',(3.3,2.20,5.5))]:
        camera.location=B(position);aim(camera,(0,1.51,0));scene.render.filepath=str(work/f'小满-Blender-{label}.png')
        bpy.ops.render.render(write_still=True)
