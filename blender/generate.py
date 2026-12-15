"""Original Pocket Foundry miniatures. Run with blender -b -P blender/generate.py -- robot truck props sprites"""
import bpy, math, random, json, sys, struct
from pathlib import Path
from mathutils import Vector, Matrix
from math import pi, sin, cos

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "public/models"
ART = ROOT / "public/art"
for directory in (MODELS, ART):
    directory.mkdir(parents=True, exist_ok=True)
random.seed(37)
bpy.context.preferences.filepaths.save_version = 0

def linear(x):
    x = int(x, 16) / 255
    return x / 12.92 if x < .04045 else ((x + .055) / 1.055) ** 2.4

def mat(name, color, metal=0, rough=.45, glow=0):
    m = bpy.data.materials.new(name)
    rgba = tuple(linear(color[i:i+2]) for i in (0,2,4)) + (1,)
    m.diffuse_color = rgba
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = rgba
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if glow:
        p.inputs['Emission Color'].default_value = rgba
        p.inputs['Emission Strength'].default_value = glow
    return m

navy = mat("Blue-black cast iron","23394a",.56)
rubber = mat("Charcoal rubber","182835",0,.73)
cyan = mat("Glacier blue enamel","26bdd5",.23,.26)
blue = mat("Deep teal underside","126184",.36)
white = mat("Warm ivory armor","f1f5e8",.25,.26)
glass = mat("Smoky glass","122d48",.48,.13)
ice = mat("Ice signal","a4ffff",.13,.18,.7)
yellow = mat("Saffron enamel","ffc03b",.35,.29)
gold = mat("Turned brass","de9a40",.77,.29)
silver = mat("Machined nickel","c4d5d9",.78,.28)
orange = mat("Safety vermilion","ee6448",.22,.36)
stone = mat("Bluestone","5c6b79",.07,.78)
slate = mat("Deep slate","354858",.06,.87)
lightstone = mat("Cut stone edge","8e9a9d",.08,.75)
wood = mat("Oiled cherry","a9663b",.07,.47)
grain = mat("Endgrain","754425",0,.64)
moss = mat("Celadon patina","69a889",.18)

parts=[]
def reset():
    for ob in list(bpy.context.scene.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    parts.clear()

def finish(name, material, bevel=0):
    ob=bpy.context.object
    ob.name=name
    ob.data.materials.append(material)
    if bevel:
        mod=ob.modifiers.new("Rounded casting", "BEVEL")
        mod.width=bevel
        mod.segments=2 if bevel >= .035 else 1
        bpy.ops.object.modifier_apply(modifier=mod.name)
        mod=ob.modifiers.new("Weighted flat faces","WEIGHTED_NORMAL")
        bpy.ops.object.modifier_apply(modifier=mod.name)
    parts.append(ob)
    return ob

def box(name, at, size, material, bevel=.03):
    bpy.ops.mesh.primitive_cube_add(size=1,location=at)
    ob=bpy.context.object
    ob.dimensions=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(name,material,min(bevel,min(size)*.46))

def cyl(name, at, radius, depth, material, axis='z', verts=20, bevel=.012, top=None):
    rot={'z':(0,0,0),'x':(0,pi/2,0),'y':(pi/2,0,0)}[axis]
    bpy.ops.mesh.primitive_cone_add(vertices=verts,radius1=radius,radius2=radius if top is None else top,depth=depth,location=at,rotation=rot)
    return finish(name,material,bevel)

def sphere(name, at, size, material):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=1,location=at)
    ob=bpy.context.object
    ob.scale=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(name,material)

def ring(name,at,major,minor,material,rot=(pi/2,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_segments=32,minor_segments=8,location=at,rotation=rot,major_radius=major,minor_radius=minor)
    return finish(name,material)

def group(name, objects=None, pivot=(0,0,0),vertex=False):
    objs=list(objects if objects is not None else parts)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs: ob.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    bpy.ops.object.join()
    ob=bpy.context.object
    ob.name=name
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    bpy.context.scene.cursor.location=pivot
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    if vertex:
        mesh=ob.data
        colors=mesh.color_attributes.new(name="Color",type='BYTE_COLOR',domain='CORNER')
        for poly in mesh.polygons:
            col=mesh.materials[poly.material_index].diffuse_color
            for index in poly.loop_indices: colors.data[index].color=col
        mesh.materials.clear()
        vmat=mat(name+" enamel","ffffff",.18,.33)
        p=next(n for n in vmat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        vc=vmat.node_tree.nodes.new('ShaderNodeVertexColor')
        vc.layer_name="Color"
        vmat.node_tree.links.new(vc.outputs['Color'],p.inputs['Base Color'])
        mesh.materials.append(vmat)
    parts.clear()
    return ob

def export(name):
    bpy.ops.export_scene.gltf(filepath=str(MODELS/(name+".glb")),export_format="GLB",export_yup=True,export_texcoords=False)

def robot():
    reset()
    for side in (-1,1):
        x=side*.16
        box("Treaded boot",(x,-.026,.085),(.23,.34,.16),navy,.05)
        box("Toe cap",(x,-.105,.118),(.222,.19,.124),cyan,.044)
        cyl("Ankle",(x,.018,.20),.075,.14,silver)
        box("Knee plate",(x,-.05,.245),(.13,.14,.14),white)
    box("Chest",(0,0,.42),(.49,.32,.36),blue,.083)
    box("Front chestplate",(0,-.115,.45),(.4,.14,.235),white,.047)
    box("Reactor",(0,-.198,.47),(.19,.028,.072),ice,.02)
    for x in (-.31,.31):
        cyl("Axle",(x,0,.49),.098,.105,navy,'x')
        box("Pauldron",(x,0,.52),(.18,.25,.18),cyan,.051)
        box("Gauntlet",(x,-.036,.365),(.149,.225,.16),white,.045)
        cyl("Emitter",(x,-.18,.375),.049,.115,navy,'y')
    box("Power pack",(0,.175,.422),(.33,.104,.285),navy,.035)
    for x in (-.10,0,.10):
        box("Rear cell",(x,.233,.435),(.041,.031,.119),ice,.014)
    box("Oversize helmet",(0,0,.767),(.65,.445,.37),cyan,.1)
    box("White crest",(0,0,.922),(.15,.35,.064),white,.029)
    box("Visor gasket",(0,-.196,.752),(.566,.102,.218),navy,.063)
    box("Faceplate",(0,-.239,.756),(.49,.053,.153),glass,.043)
    for x in (-.133,.133):
        box("Eye",(x,-.268,.761),(.085,.016,.055),ice,.018)
        cyl("Temple",((1 if x>0 else -1)*.321,0,.771),.088,.049,white,'x')
    # The camera follows from behind; keep the broad helmet panels legible at phone size.
    box("Rear gasket",(0,.216,.78),(.49,.04,.159),navy,.04)
    box("Nickel rear rail",(0,.24,.832),(.42,.034,.03),silver,.012)
    for sign in (-1,1):
        box("Raised shoulder rim",(sign*.31,.012,.608),(.16,.18,.032),white,.014)
        box("Helmet flank",(sign*.235,.045,.919),(.10,.21,.05),blue,.022)
        box("Tail light",(sign*.152,.241,.773),(.089,.032,.052),ice,.012)
    box("Rear maker plate",(0,.243,.774),(.106,.028,.057),orange,.01)
    cyl("Aerial socket",(.234,.06,.923),.042,.067,navy)
    cyl("Aerial",(.234,.06,.98),.015,.095,silver)
    sphere("Aerial light",(.234,.06,1.031),(.038,.038,.038),orange)
    group("Robot",vertex=True)
    export("robot")

if __name__=="__main__" and "robot" in sys.argv: robot()

def truck():
    reset()
    box("Undercarriage",(0,0,.30),(.89,1.51,.26),navy,.085)
    box("Saffron hull",(0,.015,.51),(.98,1.39,.38),yellow,.11)
    box("Engine grille",(0,-.575,.585),(.75,.29,.11),navy,.04)
    for x in [-.26,-.13,0,.13,.26]:
        box("Vane",(x,-.58,.651),(.049,.23,.025),silver,.009)
    box("Cab frame",(0,-.14,.77),(.70,.54,.41),gold,.077)
    box("Wrap windshield",(0,-.16,.818),(.674,.518,.222),glass,.052)
    box("Roof",(0,-.13,.987),(.773,.585,.103),yellow,.041)
    for x in (-.346,.346):
        box("Pillar",(x,-.14,.817),(.035,.045,.23),gold,.009)
        box("Headlamp",(x,-.69,.557),(.14,.064,.099),ice,.033)
    cyl("Beacon pedestal",(0,-.15,1.043),.082,.052,navy)
    sphere("Warning beacon",(0,-.15,1.077),(.062,.062,.072),orange)
    cyl("Borer joint",(0,-.776,.421),.217,.20,navy,'y')
    group("Body",vertex=True)
    for upgrade in (False,True):
        suffix="Plus" if upgrade else ""
        p=(0,-.98,.42)
        seg=12 if upgrade else 8
        cyl("Cone",(0,-1.013,.42),.235 if upgrade else .192,.56,silver,'y',seg,0,.016)
        # Short auger flights follow the taper and remain readable when spinning.
        for i in range(25 if upgrade else 19):
            t=i/(25 if upgrade else 19)
            a=t*pi*5
            r=(.222 if upgrade else .178)*(1-t)+.018
            ob=box("Flight",(cos(a)*r,-.749-.53*t,.42+sin(a)*r),(.072,.095,.069),gold if upgrade else navy,.014)
            ob.rotation_euler.y=-a
        group("Drill"+suffix,pivot=p,vertex=True)
        for s in (-1,1):
            x=s*.51
            r=.272 if upgrade else .226
            for y in (-.40,.44):
                cyl("Rubber tire",(x,y,.267),r,.162,rubber,'x',20,.025)
                cyl("Rim",(x+s*.086,y,.267),r*.68,.031,gold if upgrade else silver,'x')
                cyl("Bearing",(x+s*.11,y,.267),r*.33,.032,navy,'x',8)
                for k in range(10):
                    a=2*pi*k/10
                    pad=box("Tread",(x,y+r*sin(a),.267+r*cos(a)),(.169,.09,.041),navy,.012)
                    pad.rotation_euler.x=-a
                label=("Wheel" if y<0 else "WheelRear")+("L" if s==-1 else "R")+suffix
                group(label,pivot=(x,y,.267),vertex=True)
    box("Cargo floor",(0,.412,.681),(.744,.674,.095),navy)
    for s in (-1,1):
        box("Sideboard",(s*.37,.416,.79),(.080,.659,.247),yellow)
        box("Rail",(s*.37,.416,.932),(.097,.686,.044),silver)
    box("Tailgate",(0,.727,.794),(.755,.082,.252),yellow)
    group("Bed",pivot=(0,.408,.666),vertex=True)
    export("truck")

def ore_nodes(crystalline):
    base=sphere("Host rock",(0,0,.255),(.49,.44,.34),slate if crystalline else stone)
    for v in base.data.vertices:
        v.co *= random.uniform(.84,1.11)
        v.co.z=max(v.co.z,-.249)
    mats=[mat("Amethyst","8972ef",.23,.25), mat("Violist","bb9aff",.23,.24)] if crystalline else [mat("Hammered copper","e68b58",.54,.34),mat("Copper oxide","ad664b",.50,.39)]
    for x,y,h,r in [(-.19,.05,.36,.15),(.074,.016,.52,.163),(.241,-.13,.217,.134),(-.05,-.23,.224,.106)]:
        z=.25+h*.5
        ob=cyl("Prism",(x,y,z),r,h,mats[int(x>0)],verts=5,bevel=.01,top=.70*r)
        ob.rotation_euler.y=x*1.2
        tip=cyl("Termination",(x+sin(ob.rotation_euler.y)*h/2,y,z+h*.45),r*.73,h*.33,mats[int(x>0)],verts=5,bevel=0,top=0)
        tip.rotation_euler.y=x*1.2

def props():
    for name in ("copper","crystal","block","chip","course","gatepost","depot"):
        reset()
        if name in ("copper","crystal"): ore_nodes(name=="crystal")
        if name=="block":
            box("Masonry block",(0,0,.26),(1,.64,.52),stone,.062)
            box("Face panel",(0,-.322,.26),(.86,.028,.383),lightstone,.015)
            for x in (-.33,.33): cyl("Anchor",(x,-.342,.26),.043,.028,slate,'y',6,.005)
        if name=="chip":
            ob=sphere("Fracture",(0,0,.066),(.112,.068,.076),lightstone)
        if name=="course":
            box("Deck slab",(0,0,-.14),(6,3,.28),slate)
            box("Road surface",(0,0,.012),(5.74,2.95,.046),stone)
            for s in (-1,1):
                box("Barrier",(s*2.91,0,.11),(.14,2.99,.23),navy)
                box("Stripe",(s*2.78,0,.045),(.069,2.82,.013),yellow,.005)
                for y in (-.98,0,.98):
                    box("Runway lamp",(s*2.92,y,.233),(.084,.23,.018),ice,.005)
        if name=="gatepost":
            box("Socket",(0,0,.10),(.49,.44,.2),navy)
            box("Post",(0,0,.82),(.225,.239,1.47),blue)
            box("Pulse tube",(0,-.124,.85),(.098,.035,1.27),ice)
            box("Cap",(0,0,1.62),(.33,.34,.143),white)
        if name=="depot":
            box("Dock base",(0,0,.073),(2.2,2.05,.146),navy,.08)
            box("Weighbridge",(0,-.105,.150),(1.91,1.65,.105),moss,.044)
            for y in (-.67,-.36,-.05,.26,.57):
                box("Platen groove",(0,y,.211),(1.6,.023,.01),blue,.003)
            for x in (-.94,.94):
                box("Upright",(x,.76,.632),(.13,.18,1.12),yellow)
                box("Lamp",(x,.75,1.226),(.18,.21,.088),ice)
            box("Header",(0,.76,1.11),(1.95,.18,.255),navy,.04)
            for x in [-.58,-.29,0,.29,.58]:
                cylinder=cyl("Coin seal",(x,.658,1.118),.076,.034,gold,'y',16)
        group(name.title(),vertex=True)
        export(name)

if __name__=="__main__" and "truck" in sys.argv: truck()
if __name__=="__main__" and "props" in sys.argv: props()

def line(name, pts, thickness, material):
    curve=bpy.data.curves.new(name,"CURVE")
    curve.dimensions='3D'
    curve.resolution_u=2
    curve.bevel_depth=thickness
    curve.bevel_resolution=1
    spline=curve.splines.new('POLY')
    spline.points.add(len(pts)-1)
    for v,pt in zip(spline.points,pts): v.co=(*pt,1)
    ob=bpy.data.objects.new(name,curve)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(material)
    parts.append(ob)
    return ob

def stonewall(width,height,course_count,back=-.04):
    step=height/course_count
    for row in range(course_count):
        x=-width/2
        while x<width/2-.02:
            length=min(width/2-x,step*(1.10 if row%2 and x== -width/2 else random.uniform(1.7,2.18)))
            if width/2-x-length<.18:length=width/2-x
            box("Cut masonry",(x+length/2,back+random.uniform(-.012,.012),(row+.5)*step-height/2),(max(.012,length-.025),.27,step-.027),random.choice([stone,stone,slate,lightstone]),.027)
            x+=length

def arch(width,height,depth,material):
    r=width*.50
    z=height/2-r
    for s in (-1,1):
        box("Jamb",(s*(r-.095),0,(z-height/2)*.50),(.19,depth,z+height/2),material,.027)
    for k in range(9):
        a=pi*(k+.5)/9
        ob=box("Voussoir",((r-.096)*cos(a),0,z+(r-.096)*sin(a)),((r-.09)*pi/9*.99,depth,.202),material,.017)
        ob.rotation_euler.y=pi/2-a

def figure(style):
    suit=white if style=="hero" else (orange if style=="worker" else navy)
    trim=cyan if style=="hero" else (yellow if style=="worker" else orange)
    for s in (-1,1):
        box("Sturdy boot",(s*.165,-.035,.095),(.247,.342,.191),navy,.064)
        box("Trouser leg",(s*.147,.018,.234),(.176,.224,.243),blue,.053)
    box("Fitted jacket",(0,0,.477),(.50,.336,.397),suit,.10)
    for s in (-1,1):
        ob=box("Sleeve",(s*.295,-.01,.478),(.175,.23,.28),trim,.071)
        ob.rotation_euler.y=s*-.24
        sphere("Gauntlet",(s*.325,-.064,.358),(.104,.106,.11),navy)
    box("Belt",(0,-.012,.347),(.46,.325,.072),navy,.029)
    box("Brass buckle",(0,-.182,.35),(.104,.032,.072),gold,.017)
    if style=="worker":
        skin=mat("Miner complexion","c98962",0,.59)
        sphere("Face",(0,-.028,.82),(.256,.208,.235),skin)
        for x in (-.081,.081):sphere("Eyes",(x,-.216,.84),(.022,.013,.029),rubber)
        sphere("Hardhat",(0,.008,.968),(.303,.235,.196),yellow)
        box("Visor brim",(0,-.035,.949),(.618,.493,.069),gold,.029)
        cyl("Lamp ring",(0,-.24,1.0),.081,.056,navy,'y')
        cyl("Headlamp",(0,-.272,1.0),.058,.022,ice,'y')
        for x in (-.163,.163):box("Hi-vis tape",(x,-.161,.505),(.052,.031,.252),white,.009)
    else:
        box("Helmet",(0,0,.835),(.568,.420,.375),trim,.099)
        box("Gasket",(0,-.199,.81),(.50,.079,.158),glass,.041)
        for x in (-.118,.118):
            eye=box("Eye",(x,-.242,.818),(.092,.015,.047),ice if style=="hero" else yellow,.011)
            if style=="enemy": eye.rotation_euler.y=-.32 if x<0 else .32
        if style=="hero":
            box("Crest",(0,0,1.03),(.10,.318,.105),white,.032)
            ob=box("Shield",(-.37,-.13,.48),(.29,.129,.345),cyan,.069)
            box("Shield boss",(-.37,-.206,.48),(.116,.034,.119),white,.026)
        else:
            for s in (-1,1):
                horn=cyl("Horn",(s*.238,.002,1.05),.075,.185,white,verts=6,top=0)
                horn.rotation_euler.y=s*.46

def surf(name):
    aquamarine=mat("Turquoise water","169ac2",.12,.21,.18)
    aqua=mat("Ripple light","94f5f4",.13,.21,.45)
    basalt=mat("Basalt","49525b",.04,.81)
    magma=mat("Incandescent magma","ff711d",.04,.46,.55)
    embers=mat("Golden seam","ffd35b",.12,.32,1.1)
    if name=="water":
        box("Water volume",(0,0,0),(2.34,.363,.64),aquamarine,.081)
        for x,z,w in [(-.67,.226,.58),(.10,.202,.60),(.84,.234,.35),(-.15,.114,.32)]:
            line("Wave crest",[(x+w*(i/14-.5),-.180,z+.019*sin(i*pi/7)) for i in range(15)],.011,aqua)
        for k in range(11):
            x=random.uniform(-1.04,1.04); z=random.uniform(-.25,.085); r=random.uniform(.012,.035)
            ring("Air pocket",(x,-.175,z),r,.0035,aqua)
    elif name=="lava":
        box("Incandescent bed",(0,0,-.006),(2.33,.43,.41),magma,.064)
        crustmat=mat("Cooling crust","8b382b",.06,.76)
        for k in range(13):
            x=-1.04+k*.173
            z=random.uniform(-.114,.079)
            ob=sphere("Floating basalt",(x,-.163,z),(.105+random.random()*.051,.079,.052+random.random()*.061),crustmat)
            ob.rotation_euler.y=random.uniform(-1.0,1.0)
        for pts in [[(-1.08,.079),(-.77,.043),(-.70,-.06),(-.48,-.04),(-.29,-.13)], [(-.76,.045),(-.55,.102),(-.42,.079)], [(.013,-.035),(.20,.029),(.38,-.042),(.49,-.019),(.59,-.085)],[(.39,-.04),(.44,.066),(.61,.095)],[(.76,.031),(.87,-.058),(1.07,-.023)]]:
            line("Incandescent split",[(x,-.222,z) for x,z in pts],.014,embers)
    else:
        box("Bedrock",(0,0,-.035),(2.33,.43,.39),basalt,.055)
        for k in range(7):
            x=-.981+k*.327
            ob=box("Cooled slab",(x,0,.121),(.325,.423,.111),lightstone,.024)
            ob.rotation_euler.y=random.uniform(-.045,.045)
            line("Quench crack",[(x-.066,-.217,.109),(x-.049,-.217,.074),(x+.015,-.217,.066)],.007,basalt)

def plank(kind):
    length=3.2
    metal=kind=="metal"
    material=silver if metal else wood
    box("Bar",(0,0,0),(length,.16,.70),navy if metal else grain,.065)
    box("Beveled face",(0,-.066,.008),(length-.032,.107,.65),material,.064)
    if metal:
        for x in (-1.25,1.25):
            for z in (-.208,.208):
                cyl("Rivet",(x,-.124,z),.028,.017,navy,'y',12,.003)
        for z in (-.210,.210):box("Pressed rib",(0,-.122,z),(1.97,.021,.026),lightstone,.01)
    else:
        for k in range(13):
            x=random.uniform(-1.50,.4)
            end=random.uniform(min(1.53,x+.32),1.54)
            z=random.uniform(-.268,.268)
            amp=random.uniform(.008,.024)
            line("Wood fibre",[(x+(end-x)*i/13,-.123,z+amp*sin(i*.43+k)) for i in range(14)],.0045,grain)

def sprite(name):
    if name in ("water","lava","platform"): surf(name)
    if name=="stone":stonewall(2.8,1,2)
    if name=="pin":
        cyl("Brass stem",(-.18,0,0),.074,1.91,gold,'x',24,.02)
        cyl("Sleeve",(.67,0,0),.121,.157,silver,'x',20)
        ring("Pull ring",(1.011,0,0),.268,.072,gold)
        cyl("Pin nose",(-1.166,0,0),.072,.19,gold,'x',16,.004,.011).rotation_euler.y=-pi/2
    if name in ("worker","hero","enemy"): figure(name)
    if name in ("exit","gate"):
        arch(1.40,1.78,.28,lightstone if name=="exit" else gold)
        box("Threshold",(0,0,-.867),(1.52,.39,.146),slate)
        if name=="gate":
            for x in (-.36,-.18,0,.18,.36):box("Grille",(x,.064,-.030),(.039,.047,1.56-abs(x)*.8),navy)
            for z in (-.25,.24):box("Cross rail",(0,.068,z),(1.03,.061,.052),navy)
    if name=="room":
        stonewall(2.5,1.38,4,.14)
        box("Back recess",(0,-.029,.019),(1.94,.11,1.01),slate,.03)
        for s in (-1,1):
            for i in range(4):box("Pier",(s*1.10,-.095,-.49+i*.327),(.285,.35,.317),stone,.029)
        box("Lintel",(0,-.10,.736),(2.60,.37,.19),lightstone,.034)
        box("Balcony",(0,-.16,-.73),(2.67,.64,.189),lightstone,.039)
        box("Band course",(0,-.06,-.86),(2.43,.36,.112),slate,.017)
    if name=="bridge":
        for s in (-1,1):
            box("Spine",(0,s*.14,-.112),(2.27,.125,.167),grain)
        for i in range(9):box("Sleeper",((i-4)*.25,0,0),(.235,.465,.122),wood)
        for x in (-1.04,1.04):
            box("Post",(x,0,.105),(.124,.132,.352),gold)
        line("Rope",[(-1.04,0,.24),(-.45,0,.153),(0,0,.133),(.45,0,.153),(1.04,0,.24)],.026,gold)
    if name=="lamp":
        box("Wall bracket",(0,.008,.052),(.137,.183,.52),navy)
        cyl("Base",(0,-.11,-.20),.196,.082,gold,verts=8)
        cyl("Lamp glass",(0,-.11,.009),.129,.366,mat("Lamp amber","ffbe47",0,.27,1.0),verts=8,top=.147)
        cyl("Cap",(0,-.11,.224),.205,.125,navy,verts=8,top=.095)
        for x in (-.108,.108):box("Cage",(x,-.20,.01),(.023,.024,.37),navy,.005)
    if name in ("wood","metal"):plank(name)
    if name in ("hole","screw"):
        cyl("Socket flange",(0,0,0),.38,.10,navy,'y',40,.025)
        cyl("Machined lip",(0,-.054,0),.33,.044,silver,'y',40,.02)
        cyl("Bore",(0,-.079,0),.251,.01,rubber,'y',32,.002)
        if name=="screw":
            cyl("Washer",(0,-.091,0),.319,.056,gold,'y',32,.013)
            cyl("Bolt",(0,-.144,0),.274,.123,silver,'y',8,.037)
            for a in (-pi/4,pi/4):
                slit=box("Recess",(0,-.208,0),(.315,.018,.063),navy,.012)
                slit.rotation_euler.y=a
    if name=="tray":
        box("Tray shell",(0,0,0),(3.06,.386,.39),navy,.074)
        box("Lower lip",(0,-.19,-.04),(3.01,.113,.227),silver,.045)
        box("Rubber inset",(0,-.011,.170),(2.76,.270,.09),rubber,.031)
        for s in (-1,1):box("End",(s*1.43,-.04,.093),(.163,.404,.326),gold)
    if name=="bench":
        box("Bench base",(0,.13,0),(3.22,.28,3.27),grain,.091)
        for i in range(6):
            x=(i-2.5)*.512
            box("Plank",(x,0,0),(.503,.16,3.08),wood,.026)
            for k in range(7):
                base=x+random.uniform(-.216,.216)
                z=random.uniform(-1.42,1.02)
                line("Long grain",[(base+.012*sin(j*.7+k),-.083,z+j*.057) for j in range(8)],.0035,grain)
        for s in (-1,1):
            for t in (-1,1):
                cyl("Corner cap",(s*1.467,-.099,t*1.427),.065,.06,navy,'y',8)

SPRITES="stone water lava pin worker exit platform room bridge hero enemy lamp gate wood metal screw hole tray bench".split()

def render_sprite(name):
    reset()
    sprite(name)
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.samples=10
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=3
    scene.render.film_transparent=True
    scene.render.threads_mode='FIXED'
    scene.render.threads=4
    scene.world.use_nodes=True
    bg=next(n for n in scene.world.node_tree.nodes if n.type=='BACKGROUND')
    bg.inputs[0].default_value=(.73,.81,1,1)
    bg.inputs[1].default_value=.42
    scene.view_settings.view_transform='AgX'
    scene.render.image_settings.color_mode='RGBA'
    scene.render.image_settings.color_depth='8'
    corners=[]
    bpy.context.view_layer.update()
    for ob in parts:
        corners.extend(ob.matrix_world @ Vector(c) for c in ob.bound_box)
    center=sum(corners,Vector())/len(corners)
    # A common orthographic direction keeps all pieces in the same diorama.
    direction=Vector((.040,-1,.152)).normalized()
    rotation=(-direction).to_track_quat('-Z','Y')
    right=rotation @ Vector((1,0,0))
    up=rotation @ Vector((0,1,0))
    bx=[p.dot(right) for p in corners]; by=[p.dot(up) for p in corners]
    w,h=max(bx)-min(bx),max(by)-min(by)
    focus=center+right*((max(bx)+min(bx))/2-center.dot(right))+up*((max(by)+min(by))/2-center.dot(up))
    bpy.ops.object.camera_add(location=focus+direction*9)
    camera=bpy.context.object
    camera.rotation_euler=rotation.to_euler()
    camera.data.type='ORTHO'
    camera.data.ortho_scale=max(w,h)*1.027
    scene.camera=camera
    longest=512 if name in ("bench","room","wood","metal","pin","stone","tray") else 300
    scene.render.resolution_x=max(64,round(longest*w/max(w,h)))
    scene.render.resolution_y=max(64,round(longest*h/max(w,h)))
    scene.render.resolution_percentage=100
    for pos,power,size,color in [((-3,-4,5),430,3.2,(1,.86,.72)),((3,-2,2),210,2.3,(.63,.82,1)),((1.8,1.6,3),460,1.6,(1,.85,.62))]:
        bpy.ops.object.light_add(type='AREA',location=pos)
        ob=bpy.context.object
        ob.rotation_euler=(-Vector(pos)).to_track_quat('-Z','Y').to_euler()
        ob.data.energy=power;ob.data.shape='DISK';ob.data.size=size;ob.data.color=color
    scene.render.filepath=str(ART/(name+".png"))
    bpy.ops.render.render(write_still=True)

if __name__=="__main__" and "sprites" in sys.argv:
    requested=[name for name in sys.argv if name in SPRITES]
    for name in requested or SPRITES: render_sprite(name)
