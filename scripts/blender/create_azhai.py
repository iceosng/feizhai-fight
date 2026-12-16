"""Sculpt the A-Zhai face and hood in Blender. No external textures or input files.
Blender 4.3: blender -b -t 4 -P scripts/blender/create_azhai.py -- [preview directory]
Scene coordinates below are glTF Y-up, facing +Z. HEAD and OUTFIT have independent origins.
"""
import bpy,bmesh, math, pathlib, sys
from mathutils import Vector
from math import cos,sin,pi,exp,sqrt
ROOT=pathlib.Path(__file__).resolve().parents[2]
OUT=ROOT/'public/models/blender-azhai.glb'
WORK=pathlib.Path(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else ROOT.parent/'blender-azhai-work'
WORK.mkdir(parents=True,exist_ok=True); OUT.parent.mkdir(parents=True,exist_ok=True)
HIGH='--high-detail' in sys.argv
if HIGH: OUT=WORK/'azhai-full-detail.glb'
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
def B(p): x,y,z=p; return (x,-z,y)
def lin(a): return a/12.92 if a<.04045 else ((a+.055)/1.055)**2.4
def C(h): return tuple(lin(((h>>k)&255)/255) for k in (16,8,0))+(1,)
def mix(a,b,t): return tuple(x+(y-x)*t for x,y in zip(a,b))
def mat(name, rgb, rough=.70, spec=.28, tint=False):
    m=bpy.data.materials.new(name); m.diffuse_color=C(rgb); m.use_nodes=True
    n=m.node_tree.nodes.get('Principled BSDF'); n.inputs['Base Color'].default_value=C(rgb)
    n.inputs['Roughness'].default_value=rough; n.inputs['Specular IOR Level'].default_value=spec
    if tint:
        c=m.node_tree.nodes.new('ShaderNodeVertexColor');c.layer_name='Color'
        m.node_tree.links.new(c.outputs['Color'],n.inputs['Base Color'])
    return m
skin=mat('Peach skin / baked soft blush',0xffc1a6,.73,.23,True)
ear=mat('Soft ear',0xf4a485,.74)
earin=mat('Inner ear',0xde846e,.72)
hair=mat('Chestnut root',0x492722,.69)
locks=[mat('Chestnut lock '+str(j),c,.67) for j,c in enumerate([0x5b3328,0x653e30,0x502c24,0x583125,0x6a4130])]
ink=mat('Warm lash and brow',0x573027,.78)
white=mat('Ivory eye',0xfff3e4,.70)
iris=mat('Chestnut iris soft shading',0x845137,.61,.37,True)
pupil=mat('Near black cocoa',0x321c1d,.68)
shine=mat('Warm catchlight',0xfff4dd,.61)
mouth=mat('Smile shaded interior',0x86302f,.82)
lip=mat('Smile outline',0x9d4f45,.76)
tongue=mat('Smile sienna',0xda776c,.79)
teeth=mat('Soft enamel',0xffefdc,.71)
cloth=mat('Cream fleece',0xf5e0ba,.86,.22,True)
hood=mat('Cream hood exterior',0xf0d7ab,.89)
seam=mat('Warm ribbing and pocket shadow',0xd0aa7f,.91)
band=mat('Cream knit ribbing',0xf5dfbc,.92)
rope=mat('Cotton cord',0xffeed0,.86)
bear=mat('Teddy felt',0xc99b5f,.86)
bear_dark=mat('Teddy ear inside',0xad7748,.86)
bear_pale=mat('Teddy suede muzzle',0xf4ce8f,.87)
bear_ink=mat('Teddy stitching',0x7e5031,.92)
def node(name, pos=(0,0,0), parent=None):
    o=bpy.data.objects.new(name,None); bpy.context.collection.objects.link(o);o.parent=parent;o.location=B(pos);return o
head=node('HEAD'); outfit=node('OUTFIT')
def mesh(name,points,faces,material,parent,colors=None):
    me=bpy.data.meshes.new(name);me.from_pydata([B(p) for p in points],[],faces);me.update()
    bm=bmesh.new();bm.from_mesh(me);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(me);bm.free()
    for p in me.polygons:p.use_smooth=True
    if colors:
        layer=me.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
        for a,c in zip(layer.data,colors):a.color=c
    ob=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(ob);ob.parent=parent
    ob.data.materials.append(material);return ob
def ell(name,parent,center,scale,material,tilt=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28 if HIGH else 20,ring_count=16 if HIGH else 12)
    o=bpy.context.object;o.name=name;o.parent=parent;o.location=B(center)
    o.scale=(scale[0],scale[2],scale[1]);o.rotation_euler.y=-tilt
    o.data.materials.append(material)
    for p in o.data.polygons:p.use_smooth=True
    return o
def curve(name,parent,coords,thickness,material,radii=None):
    d=bpy.data.curves.new(name,'CURVE');d.dimensions='3D';d.resolution_u=14 if HIGH else 8
    d.bevel_depth=thickness;d.bevel_resolution=3 if HIGH else 2;d.use_fill_caps=True
    s=d.splines.new('BEZIER');s.bezier_points.add(len(coords)-1)
    for j,(q,co) in enumerate(zip(s.bezier_points,coords)):
        q.co=B(co);q.handle_left_type=q.handle_right_type='AUTO'
        if radii:q.radius=radii[j]
    o=bpy.data.objects.new(name,d);bpy.context.collection.objects.link(o);o.parent=parent
    o.data.materials.append(material);return o
def cat(p,i,t):
    a,b,c,d=p[max(0,i-1)],p[i],p[i+1],p[min(len(p)-1,i+2)]
    return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)
def section(table,y):
    j=next((j for j in range(len(table)-1) if table[j+1][0]>=y),len(table)-2)
    s=max(0,min(1,(y-table[j][0])/(table[j+1][0]-table[j][0])))
    return [cat([r[k] for r in table],j,s) for k in range(1,len(table[0]))]
def skin_nose(x,y): return .070*exp(-((x/.066)**2+((y+.060)/.059)**2)) + .024*exp(-((x/.052)**2+((y-.018)/.089)**2))
face_profile=[(-.44,.012,.014,.021),(-.411,.216,.185,.011),(-.350,.341,.281,.006),(-.269,.419,.338,-.003),(-.171,.466,.389,-.008),(-.050,.483,.394,-.009),(.09,.471,.386,-.012),(.216,.447,.351,-.023),(.327,.404,.335,-.030),(.426,.302,.258,-.035),(.502,.134,.142,-.036),(.520,.010,.012,-.042)]
def facez(x,y):
    w,d,c=section(face_profile,y)
    return c+d*sqrt(max(0,1-min(.999,abs(x/max(.01,w)))**2.18))+skin_nose(x,y)
def cloz(x,y):
    w,d,c=section(cloth_profile,y)
    return c+d*sqrt(max(0,1-min(.999,abs(x/max(.01,w)))**2.14))
def surf(name,parent,table,material,shape=None,color=None):
    vertices=[];faces=[];colors=[];N=72 if HIGH else 56;sub=5 if HIGH else 3;S=(len(table)-1)*sub+1
    for i in range(S):
        j=min(i//sub,len(table)-2);t=i/sub-j;y=table[j][0]*(1-t)+table[j+1][0]*t
        w,d,c=section(table,y)
        for k in range(N):
            ang=2*pi*k/N;x=w*sin(ang)
            z=c+(1 if cos(ang)>=0 else -1)*d*abs(cos(ang))**.92
            if shape:x,z=shape(x,y,z,ang)
            vertices.append((x,y,z))
            if color:colors.append(color(x,y,z))
            if i:
                a=(i-1)*N+k;b=(i-1)*N+(k+1)%N
                faces.append((a,a+N,b+N,b))
    faces.extend((tuple(reversed(range(N))),tuple(range((S-1)*N,S*N))))
    return mesh(name,vertices,faces,material,parent,colors or None)
def skin_color(x,y,z):
    blush=exp(-(((abs(x)-.303)/.128)**2+((y+.126)/.078)**2))*.49
    rose=exp(-((x/.079)**2+((y+.066)/.052)**2))*.30
    chin=exp(-((y+.407)/.055)**2)*.13
    return mix(C(0xffc4a7),C(0xe8826d),min(.68,(blush+rose+chin)*max(0,min(1,z*6))))
surf('Seamless sculpted cheeks, chin and nose',head,face_profile,skin,lambda x,y,z,a:(x,facez(x,y) if cos(a)>=0 else z),skin_color)
ell('Neck / overlaps hood socket',head,(0,-.433,-.035),(.185,.158,.171),ear)
for s in [-1,1]:
    ell('Rounded ear '+str(s),head,(s*.443,-.121,-.015),(.099,.112,.077),ear,s*.19)
    ell('Blended inner concha '+str(s),head,(s*.479,-.129,.042),(.036,.059,.012),earin,s*.25)

# Radial patches sit along the sculpt, not flat decals or eyeballs sticking out of the face.
def patch(name,parent,center,samples,offset,material,world=None,rings=4,color=None):
    cx,cy=center; pp=[]; ff=[]; n=len(samples); colors=[]
    def point(x,y):
        if world is None:return (x,y,facez(x,y)+offset)
        a,b,c=world
        return (x-a,y-b,facez(x,y)+offset-c)
    pp.append(point(cx,cy))
    if color:colors.append(color(cx,cy,0))
    for ir in range(1,rings+1):
        f=ir/rings
        for ix,(x,y) in enumerate(samples):
            ixx=cx+(x-cx)*f;iyy=cy+(y-cy)*f
            pp.append(point(ixx,iyy))
            if color:colors.append(color(ixx,iyy,f))
            if ir==1:ff.append((0,1+ix,1+(ix+1)%n))
            else:
                a=1+(ir-2)*n+ix;b=1+(ir-2)*n+(ix+1)%n
                ff.append((a,a+n,b+n,b))
    return mesh(name,pp,ff,material,parent,colors or None)
def ellipse(x,y,rx,ry,n=(48 if HIGH else 36)):return [(x+rx*cos(t*2*pi/n),y+ry*sin(t*2*pi/n)) for t in range(n)]
def bez(a,b,c,d,t):return tuple((1-t)**3*a[k]+3*(1-t)**2*t*b[k]+3*(1-t)*t*t*c[k]+t**3*d[k] for k in range(len(a)))
def linepath(xy,offset=.015):return [(x,y,facez(x,y)+offset) for x,y in xy]
for s,L in [(-1,'L'),(1,'R')]:
    x=s*.158;y=.006; xyz=(x,y,facez(x,y)+.017);group=node('EYE_'+L,xyz,head)
    rim=ellipse(x,y,.097,.078)
    patch('Soft cream sclera '+L,group,(x,y),rim,.018,white,xyz)
    ix=x+.005;iy=y-.007
    def iris_tints(a,b,r):
        glow=max(0,min(1,.43-(b-iy)*10 + .16*(a-ix)*10))
        radial=max(0,r-.74)*3.2
        return mix(mix(C(0x613a32),C(0xb67a4e),glow),C(0x493035),radial)
    patch('Amber gradient '+L,group,(ix,iy),ellipse(ix,iy,.058,.066,32),.022,iris,xyz,6,iris_tints)
    patch('Dark oval pupil '+L,group,(ix-.002,iy+.006),ellipse(ix-.002,iy+.006,.032,.041,26),.025,pupil,xyz,2)
    for dx,dy,r in [(-.018,.023,.010),(.017,-.023,.004)]:
        patch('Glint '+L,group,(ix+dx,iy+dy),ellipse(ix+dx,iy+dy,r,r,18),.028,shine,xyz,3)
    ups=[(x+.095*cos(t*pi/11),y+.076*sin(t*pi/11)) for t in range(12)]
    coords=[(at-x,by-y,facez(at,by)+.020-xyz[2]) for at,by in ups]
    curve('Soft upper lash '+L,group,coords,.009,ink,[.34,.64,.82,.94,1,1,1,1,.96,.82,.62,.30])
    curve('Relaxed brow '+L,head,linepath([(x-.081,.116),(x-.052,.144),(x-.013,.153),(x+.033,.146),(x+.069,.125)],.012),.018,ink,[.27,.72,1,.73,.23])
# Smiling lip cut follows the curved face. All white enamel is confined below its upper contour.
upper=[bez((-.116,-.154),(-.061,-.186),(.025,-.155),(.103,-.139),i/24) for i in range(25)]
lower=[bez((.103,-.139),(.063,-.281),(-.073,-.300),(-.116,-.154),i/24) for i in range(25)]
patch('Curved smiling opening',head,(0,-.205),upper[:-1]+lower[:-1],.020,mouth)
curve('Upper smile edge',head,linepath(upper[::3],.024),.007,lip,[.6,1,1,1,1,1,1,1,.56])
tooth=[bez((-.079,-.166),(-.026,-.179),(.019,-.163),(.064,-.153),i/15) for i in range(16)]
tooth+= [bez((.064,-.153),(.059,-.180),(-.050,-.199),(-.079,-.166),i/15) for i in range(16)]
patch('Single inset arc of enamel',head,(-.002,-.170),tooth,.027,teeth)
patch('Lower warm smile accent',head,(0,-.234),ellipse(0,-.234,.046,.016),.026,tongue)

# Main hair wraps both sides and the nape; ten tapered lobes follow a layered crown.
N=84 if HIGH else 64;rows=23 if HIGH else 17
vs=[];fs=[]
for j in range(rows+1):
    v=j/rows
    for k in range(N):
        t=k/N*2*pi
        # A soft asymmetric hairline: sides almost reach ears, back drapes down into nape.
        front=max(0,cos(t));back=max(0,-cos(t))
        edge=1.49-.49*front+.66*back+.079*sin(t*3+.7)
        a=.008+v*edge
        x=.478*sin(a)*sin(t)
        y=.088+.494*cos(a)+.017*sin(t*6+v*2)*sin(pi*v)
        z=-.026+.41*sin(a)*cos(t)
        vs.append((x,y,z))
        if j: e=(j-1)*N+k;other=(j-1)*N+(k+1)%N;fs.append((e,e+N,other+N,other))
fs.extend([tuple(reversed(range(N))),tuple(range(rows*N,(rows+1)*N))])
mesh('Continuous short hair cap / tapered hairline',vs,fs,hair,head)
def lock(name,coords,weights,material):
    vv=[];ff=[];N=18 if HIGH else 14;S=26 if HIGH else 21
    pp=[Vector(p) for p in coords]
    for j in range(S):
        t=j/(S-1);p=Vector(bez(*pp,t));dp=Vector(bez(*pp,min(1,t+.003)))-Vector(bez(*pp,max(0,t-.003)))
        f=Vector((0,0,1));u=dp.normalized().cross(f).normalized();n=u.cross(dp.normalized()).normalized()
        w=cat(weights,min(int(t*4),3),min(1,t*4-int(t*4)) if t<1 else 1)*(.92+.08*sin(pi*t))
        for k in range(N):
            angle=k/N*2*pi
            q=p+u*cos(angle)*w+n*sin(angle)*w*.54
            vv.append(tuple(q))
            if j:a=(j-1)*N+k;b=(j-1)*N+(k+1)%N;ff.append((a,a+N,b+N,b))
    ff.extend([tuple(reversed(range(N))),tuple(range((S-1)*N,S*N))])
    return mesh(name,vv,ff,material,head)
hair_controls=[
 ([(.185,.489,.278),(.053,.569,.303),(-.126,.370,.463),(-.253,.241,.356)],[.025,.110,.125,.079,.002]),
 ([(.144,.470,.287),(.080,.546,.376),(-.015,.312,.493),(-.165,.272,.401)],[.021,.103,.113,.073,.002]),
 ([(.105,.510,.203),(-.052,.628,.182),(-.284,.466,.311),(-.344,.556,.264)],[.022,.095,.100,.069,.002]),
 ([(-.012,.467,.306),(-.178,.427,.382),(-.331,.382,.337),(-.420,.329,.205)],[.025,.104,.095,.060,.002]),
 ([(-.235,.370,.226),(-.350,.332,.314),(-.430,.262,.251),(-.421,.165,.225)],[.023,.086,.091,.060,.002]),
 ([(.196,.489,.258),(.313,.430,.329),(.398,.371,.268),(.423,.303,.171)],[.027,.100,.107,.072,.002]),
 ([(.286,.425,.195),(.385,.363,.265),(.466,.271,.150),(.457,.196,.101)],[.019,.082,.090,.056,.002]),
 ([(.146,.496,.135),(.134,.572,.100),(.101,.596,.067),(.074,.635,-.004)],[.017,.049,.044,.029,.002]),
 ([(-.206,.430,.139),(-.280,.462,.087),(-.434,.386,.050),(-.470,.422,.008)],[.019,.067,.074,.057,.002]),
]
for j,(p,ws) in enumerate(hair_controls):
    lock('Swept chestnut lock '+str(j+1),p,ws,locks[j%len(locks)])

cloth_profile=[(.686,.010,.010,-.013),(.712,.340,.253,-.008),(.756,.452,.310,.003),(.819,.533,.363,.012),(.926,.567,.404,.022),(1.050,.575,.406,.015),(1.174,.544,.379,.004),(1.285,.498,.342,-.020),(1.392,.476,.305,-.042),(1.480,.408,.268,-.048),(1.554,.294,.218,-.042),(1.620,.200,.154,-.043),(1.648,.012,.014,-.040)]
def drape(x,y,z,a):
    taper=exp(-((y-.785)/.110)**2)
    crease=(sin(a*8+2*y)*.017+sin(a*5-y*3)*.011)*taper
    return x*(1+crease),z+max(0,cos(a))*crease
def textile(x,y,z):
    t=.15*exp(-((y-.762)/.074)**2)+.14*min(1,abs(x)*2)*exp(-((y-.932)/.19)**2)
    return mix(C(0xf5e3bf),C(0xdbc092),max(0,t))
surf('Single continuous terry fleece with waistband folds',outfit,cloth_profile,cloth,drape,textile)
# Folded hood grows out from the back and wraps into a tapered overlapping collar.
h_profile=[(1.25,.044,.023,-.282),(1.32,.276,.131,-.265),(1.42,.343,.175,-.225),(1.53,.338,.169,-.184),(1.61,.311,.159,-.151),(1.685,.206,.121,-.122),(1.72,.018,.015,-.120)]
surf('Dropped hood wraps shoulders and neck',outfit,h_profile,hood)
collar=[(-.344,1.46,.182),(-.253,1.515,.237),(-.129,1.467,.272),(-.012,1.415,.290),(.127,1.465,.278),(.256,1.523,.233),(.339,1.470,.176)]
curve('Soft rolled hood collar at front',outfit,collar,.036,hood,[.38,.90,.92,.56,.92,.90,.38])
curve('Cotton stitching along hood lip',outfit,[(x,y+.019,z+.013) for x,y,z in collar],.006,rope)
for s in (-1,1):
    curve('Drawcord '+str(s),outfit,[(s*.117,1.466,.303),(s*.155,1.406,.322),(s*.169,1.338,.362),(s*.198,1.257,.387)],.012,rope)
    ell('Cord knot '+str(s),outfit,(s*.197,1.259,.385),(.017,.021,.015),band)
# Sewn teddy applique and shallow inset belly pocket, no giant attached patch blocks.
for s in (-1,1):
    ell('Teddy ear '+str(s),outfit,(s*.104,1.286,.354),(.054,.048,.014),bear,s*.24)
    ell('Teddy inner ear '+str(s),outfit,(s*.105,1.286,.366),(.026,.023,.009),bear_dark)
ell('Teddy face',outfit,(0,1.185,.391),(.142,.111,.021),bear)
ell('Teddy muzzle',outfit,(0,1.151,.411),(.060,.043,.012),bear_pale)
for s in (-1,1):
    ell('Teddy eye '+str(s),outfit,(s*.052,1.200,.413),(.011,.013,.005),bear_ink)
ell('Teddy nose',outfit,(0,1.163,.424),(.020,.013,.006),bear_ink)
curve('Teddy smiling seam',outfit,[(-.023,1.148,.425),(0,1.139,.426),(.023,1.148,.425)],.004,bear_ink,[.5,1,.5])
def fabric_path(xy,f):return [(x,y,cloz(x,y)+f) for x,y in xy]
curve('Kangaroo pocket embroidered upper seam',outfit,fabric_path([(-.228,.989),(-.139,1.008),(0,1.012),(.139,1.008),(.228,.989)],.010),.007,band)
for s in (-1,1):
    curve('Kangaroo pocket opening '+str(s),outfit,fabric_path([(s*.228,.987),(s*.249,.946),(s*.296,.871),(s*.321,.848)],.007),.008,seam,[.55,.88,1,.50])
belt=[(.727,.369,.276,.001),(.742,.438,.316,.002),(.772,.485,.345,.010),(.790,.497,.351,.011)]
surf('One continuous knitted waistband',outfit,belt,band)
for j in range(25):
    a=(j-12)*.089
    curve('Knit waist rib',outfit,[(.444*sin(a),.749,.318*cos(a)+.009),(.478*sin(a),.779,.347*cos(a)+.010)],.004,rope,[1,1])

# Export only model hierarchies; keep render-only lights and floor out of the asset.
bpy.ops.object.select_all(action='DESELECT')
for p in (head,outfit):
    for v in [p]+list(p.children_recursive):v.select_set(True)
# Convert Bézier trims for reliable GLB export, leaving scales/local axes intact.
deps=bpy.context.evaluated_depsgraph_get()
for ob in [v for p in (head,outfit) for v in p.children_recursive if v.type=='CURVE']:
    m=bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    copy=bpy.data.objects.new(ob.name+' (mesh)',m)
    bpy.context.collection.objects.link(copy)
    copy.parent=ob.parent;copy.matrix_basis=ob.matrix_basis
    copy.select_set(True)
    bpy.data.objects.remove(ob,do_unlink=True)
bpy.context.view_layer.objects.active=head
bpy.ops.export_scene.gltf(filepath=str(OUT),export_format='GLB',use_selection=True,export_yup=True,export_apply=True,export_image_format='NONE')
scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.samples=24
scene.cycles.use_denoising=False
scene.render.resolution_x=600;scene.render.resolution_y=640;scene.render.resolution_percentage=100
scene.world=bpy.data.worlds.new('Warm studio globe');scene.world.use_nodes=True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.47,.37,.31,1)
scene.world.node_tree.nodes.get('Background').inputs[1].default_value=.30
scene.view_settings.view_transform='AgX'
head.location=B((0,1.96,0))
floor=mat('Studio warm oat',0xe3b7a1,.92)
bpy.ops.mesh.primitive_plane_add(size=200)
bpy.context.object.location.z=.66; bpy.context.object.data.materials.append(floor)
def target(ob,p):ob.rotation_euler=(Vector(B(p))-ob.location).to_track_quat('-Z','Y').to_euler()
def lamp(name,p,where,w,wh):
    bpy.ops.object.light_add(type='AREA',location=B(p)); ob=bpy.context.object;ob.name=name;ob.data.energy=w;ob.data.shape='DISK';ob.data.size=wh;target(ob,where)
lamp('Warm window key',(-3.5,5,4),(0,1.6,0),440,4.8)
lamp('Broad bounced fill',(3,3,2),(0,1.6,0),165,4.0)
lamp('Soft edge light',(-1,4,-4),(0,1.7,0),490,3.0)
bpy.ops.object.camera_add();cam=bpy.context.object;scene.camera=cam
cam.data.type='ORTHO';cam.data.ortho_scale=2.18
def configure(p):cam.location=B(p);target(cam,(0,1.63,0))
configure((.84,2.31,5.7))
bpy.ops.wm.save_as_mainfile(filepath=str(WORK/'阿宅-Blender源文件.blend'))
for angle,p in [('front',(.12,1.76,6)),('side',(4.9,1.98,3.1))]:
    configure(p);scene.render.filepath=str(WORK/f'阿宅-{angle}.png')
    bpy.ops.render.render(write_still=True)
