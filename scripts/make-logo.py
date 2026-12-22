# Builds every PurplePDF icon from Harold's stamp-and-splash drawing (Dec 22).
# Usage: python3 scripts/make-logo.py path/to/drawing.png  (run from the logo work folder)
from PIL import Image, ImageDraw, ImageFont
import shutil
R='/home/claude/bentopdf/'
P=(142,68,173)
F='/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf'
up=Image.open(__import__('sys').argv[1] if len(__import__('sys').argv)>1 else 'up.png').convert('RGBA')
ic=up.crop((160,168,1184,1192))
W=1024
def rounded_mask(size, radius_frac=0.22, scale=4):
    m=Image.new('L',(size*scale,size*scale),0)
    ImageDraw.Draw(m).rounded_rectangle((0,0,size*scale-1,size*scale-1),radius=int(size*scale*radius_frac),fill=255)
    return m.resize((size,size),Image.LANCZOS)
def rot_text(img, text, size, center, angle, fill):
    f=ImageFont.truetype(F,size); b=f.getbbox(text)
    layer=Image.new('RGBA',(b[2]-b[0]+40,b[3]-b[1]+40),(0,0,0,0))
    ImageDraw.Draw(layer).text((20-b[0],20-b[1]),text,font=f,fill=fill)
    layer=layer.rotate(angle,resample=Image.BICUBIC,expand=True)
    img.alpha_composite(layer,(int(center[0]-layer.width/2),int(center[1]-layer.height/2)))
def whiteout(img):
    ImageDraw.Draw(img).polygon([(360,600),(655,560),(675,712),(380,735)],fill=(255,255,255,255))

# Full logo (home screen, app icon): Purple above PDF in the splash.
full=ic.copy(); whiteout(full)
rot_text(full,'Purple',60,(505,596),5,P+(255,))
rot_text(full,'PDF',108,(512,676),5,P+(255,))
# clean transparent rounded corners matching the drawing's shape
sq=Image.new('RGBA',(W,W),(0,0,0,0)); sq.paste(full,(0,0),rounded_mask(W,0.215))
full=sq; full.save('logo-full-1024.png')

# Small logo (favicon, logo beside the name): the stamp only, as Harold
# asked: "always the stamp only if too small for whole".
top=ic.crop((0,0,W,410))
white=Image.new('L',top.size,0); tp=top.load(); wp=white.load()
for y in range(top.height):
    for x in range(top.width):
        r,g,b,a=tp[x,y]
        if not (150<x<870 and 60<y): continue
        d=((r-P[0])**2+(g-P[1])**2+(b-P[2])**2)**.5
        v=max(0,min(255,int(255*d/170)))
        wp[x,y]=v if v>40 else 0
bbox=white.getbbox(); print('stamp bbox',bbox); amask=white.crop(bbox)
art=Image.new('RGBA',amask.size,(255,255,255,255))
mark=Image.new('RGBA',(W,W),P+(255,))
scale=(W*0.80)/max(art.size)
size=(int(art.width*scale),int(art.height*scale))
art=art.resize(size,Image.LANCZOS); amask=amask.resize(size,Image.LANCZOS)
mark.paste(art,((W-art.width)//2,(W-art.height)//2),amask)
m2=Image.new('RGBA',(W,W),(0,0,0,0)); m2.paste(mark,(0,0),rounded_mask(W,0.22)); mark=m2
mark.save('logo-mark-1024.png')

# Write the app's icons.
shutil.copy('logo-full-1024.png','/home/claude/iconwork/src.png')
full.resize((512,512),Image.LANCZOS).save(R+'desktop/icon.png')
full.resize((180,180),Image.LANCZOS).save(R+'public/images/apple-touch-icon.png')
full.resize((512,512),Image.LANCZOS).save(R+'public/images/logo.png')
mark.resize((256,256),Image.LANCZOS).save(R+'public/images/favicon.png')

# Android: launcher, round and adaptive foreground (white art on the purple background).
fg=Image.new('RGBA',(W,W),(0,0,0,0)); fp=fg.load(); px=full.load()
inner=Image.new('L',(W,W),0); ImageDraw.Draw(inner).rounded_rectangle((24,24,W-25,W-25),radius=int(W*0.19),fill=255); ip=inner.load()
for y in range(W):
    for x in range(W):
        r,g,b,a=px[x,y]
        if a<255 or not ip[x,y]: continue
        d=((r-P[0])**2+(g-P[1])**2+(b-P[2])**2)**.5
        t=max(0,min(1,d/170))
        if t>0.02: fp[x,y]=(255,255,255,int(255*t))
art_fg=fg.crop(fg.getbbox())
def foreground(size):
    c=Image.new('RGBA',(size,size),(0,0,0,0)); a=art_fg.copy(); a.thumbnail((int(size*0.60),)*2,Image.LANCZOS)
    c.paste(a,((size-a.width)//2,(size-a.height)//2),a); return c
def round_icon(size):
    base=Image.new('RGBA',(size,size),(0,0,0,0)); disc=Image.new('RGBA',(size,size),P+(255,))
    m=Image.new('L',(size*4,size*4),0); ImageDraw.Draw(m).ellipse((0,0,size*4-1,size*4-1),fill=255)
    base.paste(disc,(0,0),m.resize((size,size),Image.LANCZOS))
    a=art_fg.copy(); a.thumbnail((int(size*0.64),)*2,Image.LANCZOS)
    base.paste(a,((size-a.width)//2,(size-a.height)//2),a); return base
for d,f in {'mdpi':1,'hdpi':1.5,'xhdpi':2,'xxhdpi':3,'xxxhdpi':4}.items():
    p=R+f'android/app/src/main/res/mipmap-{d}/'
    full.resize((int(48*f),)*2,Image.LANCZOS).save(p+'ic_launcher.png')
    round_icon(int(48*f)).save(p+'ic_launcher_round.png')
    foreground(int(108*f)).save(p+'ic_launcher_foreground.png')

# Preview at real sizes on the app's dark background.
pv=Image.new('RGBA',(900,330),(11,34,38,255)); x=20
for img,size in [(full,256),(full,128),(full,48),(mark,64),(mark,40),(mark,32),(mark,16)]:
    t=img.resize((size,size),Image.LANCZOS); pv.alpha_composite(t,(x,(330-size)//2)); x+=size+24
pv.convert('RGB').save('sizes.png')
