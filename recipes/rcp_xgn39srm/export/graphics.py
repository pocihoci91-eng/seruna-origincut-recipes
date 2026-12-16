"""SERUNA 18 个 OriginCut 组件的剪映分层转换。只解释参数，不执行项目里的 JS。
输入和输出是 UTF-8 JSON。只写新媒体文件，不读写剪映的草稿数据库。
Back.Out 动画沿用组件里的 tween.js 曲线，见配方 LICENSE-Tween.txt。
"""
import json
import math
import re
import subprocess
import sys
import uuid
from fractions import Fraction
from functools import lru_cache
from math import cos, sin, pi, radians
from pathlib import Path

from PIL import Image, ImageDraw, ImageColor, ImageFont


WHITE = '#ffffff'
DARK = '#100f14'
COMPONENTS = (
    'hook-label', 'price-pop', 'deal-drop', 'impact-hit', 'twin-cannons',
    'brand-flare', 'ice-type', 'focus-sub', 'guide-arrow', 'gold-dust',
    'closing-ask', 'air-lines', 'compare-vs', 'sleep-steps', 'split-cues',
    'pad-check', 'gap-marks', 'soft-note'
)


def clip(v):
    return max(0.0, min(1.0, v))


def back(x):
    x = clip(x) - 1
    return 1 + x*x*(2.70158*x + 1.70158)


def ease(x):
    return 1 - (1 - clip(x))**3


def at(values, t):
    v = max(0, min(len(values)-1, t))
    i = int(v)
    return values[i] + (values[min(i+1, len(values)-1)] - values[i])*(v-i)


def color(v, default):
    return v if isinstance(v, str) and re.fullmatch(r'#[\da-fA-F]{6}', v) else default


def num(v):
    r = float(v)
    if not math.isfinite(r):
        raise ValueError('无效数字')
    return r


def rotate(x, y, angle):
    a = radians(angle)
    return x*cos(a) - y*sin(a), x*sin(a) + y*cos(a)


def xy(x, y, angle, dx, dy):
    a, b = rotate(dx, dy, angle)
    return x + a, y + b


def random_series():
    seed = 173
    while True:
        seed = (1664525*seed + 1013904223) & 0xffffffff
        yield seed / 4294967296


@lru_cache(maxsize=1)
def typeface():
    for name in ('msyhbd.ttc', 'msyh.ttc', 'simhei.ttf', 'NotoSansCJK-Bold.ttc'):
        try:
            return ImageFont.truetype(name, 100)
        except OSError:
            continue
    return None


def width(s, size):
    if not s:
        return 0
    face = typeface()
    if face is None:
        return size * sum(.64 if ord(k) < 128 else 1 for k in s)
    return face.getlength(s) * size / 100


def fit(s, size, limit):
    return size * min(1, limit / max(.01, width(s, size)))


def rgba(c, a):
    return ImageColor.getrgb(c) + (round(255 * clip(a)),)


def even(n):
    return max(4, 2*math.ceil(n/2))


def plane(w, h):
    return Image.new('RGBA', (even(w), even(h)))


def polygon(draw, points, fill, border=None, weight=1):
    draw.polygon(points, fill)
    if border:
        draw.line(points + [points[0]], border, max(1, round(weight)), joint='curve')


def transformed(points, x, y, ang=0, sx=1, sy=1):
    a = radians(ang)
    c, s = cos(a), sin(a)
    return [(x + sx*u*c - sy*v*s, y + sx*u*s + sy*v*c) for u, v in points]


def ellipse(x, y, rx, ry, angle=0, start=0, end=2*pi, n=48):
    return transformed([(rx*cos(start+(end-start)*i/n), ry*sin(start+(end-start)*i/n))
                        for i in range(n+1)], x, y, angle)


def quadratic(p0, p1, p2):
    return [tuple((1-t)**2*p0[i]+2*t*(1-t)*p1[i]+t*t*p2[i] for i in range(2))
            for t in (j/14 for j in range(15))]


def aa(w, h, fn):
    """透明小贴纸以双倍精度绘制，再用预乘 alpha 采样。"""
    w, h = even(w), even(h)
    img = plane(2*w, 2*h)
    fn(ImageDraw.Draw(img), w, h)
    return img.resize((w, h), Image.Resampling.LANCZOS)


def label_box(w, h, fill):
    return aa(w+4, h+4, lambda d, x, y:
              d.rounded_rectangle((4, 4, x*2-4, y*2-4), 60, fill))


def burst(fill):
    def paint(d, x, y):
        pts = [(-72, -19)]
        for control, point in [((-24,-22),(-34,-66)),((-6,-29),(25,-70)),
                               ((21,-29),(62,-43)),((31,-21),(41,4)),
                               ((25,-16),(71,-55)),((22,-33),(36,-89)),
                               ((0,-41),(-49,-79)),((-22,-32),(-72,-19))]:
            pts.extend(quadratic(pts[-1], control, point))
        polygon(d, transformed(pts, x, y, 0, 2, 2), fill, WHITE, 3)
    return aa(156, 190, paint)


def accent(angles, border, fill=WHITE):
    def paint(d, x, y):
        for a in angles:
            polygon(d, transformed([(0,-4),(68,-11),(70,8),(0,3)], x,y,a,2,2), fill,border,7)
    return aa(154, 154, paint)


def arrow(fill):
    def paint(d, x, y):
        for i in range(3):
            polygon(d, transformed([(-86,-28),(-72,-28),(-72,28),(-86,28)],
                                   x-i*58,y,0,2,2), WHITE,fill,10)
        polygon(d, transformed([(-58,-28),(37,-28),(37,-65),(133,0),
                                (37,65),(37,28),(-58,28)],x,y,0,2,2),WHITE,fill,12)
    return aa(304, 142, paint)


def marks(fill):
    def paint(d, x, y):
        for i, h in enumerate([101,115,137,115,101]):
            polygon(d, transformed([(-8,-61),(-17,-h),(16,-h),(8,-61)],
                                   x,y+160,math.degrees((i-2)*.47),2,2), fill,'#79310d',13)
    return aa(218, 142, paint)


def check(fill):
    def paint(d, x, y):
        d.ellipse((x-66,y-66,x+66,y+66),fill,WHITE,6)
        d.line([(x-34,y+2),(x-12,y+24),(x+32,y-28)], '#12200d',18,joint='curve')
    return aa(74, 74, paint)


def breeze(fill):
    def paint(d, x, y):
        pts = []
        for i in range(65):
            t=i/64
            b=1-t
            pts.append((x + 2*(-65*3*b*b*t + 66*3*b*t*t),
                        y + 2*(122*b**3+37*3*b*b*t-18*3*b*t*t-122*t**3)))
        d.line(pts, fill,32,joint='curve')
        d.line(pts, '#f9ffff',16,joint='curve')
        polygon(d,transformed([(-14,-139),(-29,-87),(19,-103)],x,y,0,2,2),'#fdffff',fill,12)
    return aa(86, 294, paint)


def cannon():
    def paint(d, x, y):
        y -= 292
        def path(points, c, b=None, w=1):
            polygon(d, transformed(points,x,y,0,2,2),c,b,2*w)
        path([(-95,0),(95,0),(73,345),(-73,345)],'#fff7a5','#ffb000',5)
        for i in range(4):
            path([(-92+i*5,50+84*i),(93-i*5,-14+84*i),(91-i*5,32+84*i),
                  (-88+i*5,95+84*i)],'#ff2a00')
        d.ellipse((x-202,y-90,x+202,y+90),'#ffb300','#fffddb',18)
        d.ellipse((x-152,y-54,x+152,y+58),'#ffd444')
        sparkle(d, x-76, y+6, 85)
    return aa(210, 412, paint)


def sparkle(d, x, y, r, alpha=1):
    if r < .35:
        return
    pts = []
    for i in range(8):
        v = r if i%2 == 0 else r*.14
        pts.append((x+v*cos(pi*i/4), y+v*sin(pi*i/4)))
    d.polygon(pts,rgba('#fffdec',alpha))
    d.ellipse((x-r*.10,y-r*.10,x+r*.10,y+r*.10),rgba(WHITE,alpha))


def confetti(sec, count):
    im=plane(1080,1920)
    d=ImageDraw.Draw(im)
    rand=random_series().__next__
    palette=['#ff2600','#ffcc04','#fff4a7','#fffdf0','#ff7600','#ffeb45']
    for i in range(count):
        side=1 if i%2 else -1
        tau=sec-rand()*.21
        v,vx=2380+rand()*1360,140+rand()*940
        x=(58 if side>0 else 1022)+side*vx*(1-math.exp(-tau*1.87))/1.87+29*sin(i+tau*10)
        y=1660-v*tau+2070*tau*tau
        w,h,angle=4+rand()*7,6+rand()*18,rand()*360+tau*(520+rand()*250)
        if tau<0 or x < -33 or x>1113 or y>1950 or y < -40:
            continue
        opacity=(.94-.31*clip(1-abs(x-540)/225))*clip((1.7-sec)*5)
        pts=transformed([(-w,-h),(w,-h*.77),(w*.64,h),(-w*.82,h*.68)],
                        x,y,angle,.18+.82*abs(cos(i+tau*11)),1)
        c=palette[i%6]
        d.polygon(pts,rgba(c,opacity))
        if i%3==0:
            tone=tuple(round(120+.53*v) for v in ImageColor.getrgb(c))
            d.polygon([pts[0],pts[1],pts[3]],tone+(round(255*opacity),))
    return im


def dust(sec, count):
    im=plane(1080,1920)
    d=ImageDraw.Draw(im)
    rand=random_series().__next__
    for i in range(count):
        x=rand()*1080+31*sin(sec*3+i)
        y=(rand()*2200+(275+rand()*320)*sec)%2200-126
        r=rand()*10+3
        phase=rand()*7+sec*(3+rand()*4)
        a=(.25 if abs(x-540)<238 and 125<y<1030 else .83)*clip((sec*30+2)/5)
        if i%6==1:
            sparkle(d,x,y,max(0,sin(phase))**6*76,a)
        else:
            angle=20*i+sec*106
            rx=r*.8*(.15+.85*abs(sin(phase)))
            d.polygon(ellipse(x,y,rx,r,angle,n=20),rgba('#dc7c18',a))
            d.polygon(ellipse(x,y,rx,r,angle,pi,2*pi,12),rgba('#fff1b8',a))
            if r>9:
                sparkle(d,x+1,y-3,r*.6,a)
    return im


def ring(sec, rx, ry, fill):
    q=sec%1.12
    b=ease(q/.39)
    a=clip((1.12-q)/.32)
    margin=42
    h=math.hypot(.16*rx,ry)+margin
    def paint(d,x,y):
        c=rgba(fill,a)
        if b>0:
            d.line(ellipse(x,y,rx*2,ry*2,-6.875,-pi*.6,-pi*.6+b*2.14*pi,130), c,26,joint='curve')
        if b>.92:
            d.line(ellipse(x+12,y-20,rx*2+26,ry*2+10,-9.17,-1.04,.78,70), c,10,joint='curve')
    return aa(2*(rx+margin), 2*h, paint)


def dashed(sec):
    q=sec%1.12
    b=ease(q/.39)
    a=clip((1.12-q)/.32)
    def paint(d,x,y):
        base=y+344
        top=base-688*b
        c=rgba(WHITE,a)
        for j in range(4):
            v=base-212*j
            if v>top+108:
                u=max(top+106,v-140)
                d.rounded_rectangle((x-18,u-18,x+18,v+18),18,c)
        if b>.18:
            d.polygon([(x,top-28),(x-86,top+118),(x+86,top+118)],c)
    return aa(98, 388, paint)


@lru_cache(maxsize=1)
def vignette():
    # 低分辨率径向蒙版放大，不需要 NumPy。
    mask = Image.new('L',(270,480))
    values = []
    for y in range(480):
        for x in range(270):
            r=clip((math.hypot(4*x-540,4*y-920)-395)/725)
            values.append(round(35*clip(r/.49)+181*clip((r-.49)/.51)))
    mask.putdata(values)
    im=plane(1080,1920)
    im.putalpha(mask.resize((1080,1920), Image.Resampling.BICUBIC))
    return im


def impact(sec):
    im=vignette().copy()
    d=ImageDraw.Draw(im)
    t=sec*30
    rand=random_series().__next__
    for _ in range(86):
        a=rand()*2*pi
        xx,yy=cos(a)*690,sin(a)*1220
        b,w=rand()*.22+.54+.1*ease(t/10),rand()*9
        d.polygon([(540+xx-w,950+yy-w),(540+xx+w,950+yy+w),(540+xx*b,950+yy*b)],
                  rgba('#090409',.23+.5*(1-clip(t/9))))
    return im


def brand_marks(sec, w, size):
    im=plane(1080,430)
    d=ImageDraw.Draw(im)
    t=sec*30
    z=.34+.66*back((t+.3)/6)
    if t<10:
        rand=random_series().__next__
        for i in range(15):
            y=215+(rand()-.5)*size
            d.rectangle((0,y,1080,y+rand()*9+2),rgba('#ff2000' if i%2 else '#ffb318',.53*(1-clip(t/10))))
    q=ease((t-2)/6)
    if q>0:
        points=quadratic((0,18),(w*.31,-28),(w*1.025,12))
        points+=quadratic(points[-1],(w*.56,-5),(18,32))
        points+=quadratic(points[-1],(-9,34),(0,18))
        polygon(d,transformed(points,540-.51*w*z,215+.62*size*z,0,q*z,z),'#ff4b09','#ffad00',2)
    for i,v in enumerate([-.34,.42,-.11]):
        f=clip((t-i*7)/14)
        sparkle(d,540+v*w*z,215-.54*size*z,32*z*sin(f*pi))
    return im


def exit_glints(sec, w, size):
    im=plane(1080,364)
    d=ImageDraw.Draw(im)
    t=sec*30
    dx=-1050*(1-ease((t+.2)/7))
    if t<7:
        rand=random_series().__next__
        for i in range(26):
            x,y=540-905+dx,182+(rand()-.5)*size
            d.rectangle((x,y,x+1220*rand()+100,y+5+rand()*12),
                        rgba(['#ff3b0c','#ffb656','#ffffea'][i%3],.55*(1-ease(t/7))))
    for a in [-32,2,34]:
        polygon(d,transformed([(0,-4),(68,-11),(70,8),(0,3)],540+dx-w/2-18,182,a,-.85,-.85),
                WHITE,'#ff3f0d',3)
    sparkle(d,540+dx+w/2-31,182-69,45*max(0,sin((t-5)*.19))**3)
    return im


def encode(path, ffmpeg, rate, count, frame):
    img=frame(0)
    w,h=img.size
    cmd=[str(ffmpeg),'-hide_banner','-loglevel','error','-nostdin','-n',
         '-f','rawvideo','-pix_fmt','rgba','-s',f'{w}x{h}','-framerate',str(rate),'-i','pipe:0',
         '-an','-c:v','prores_ks','-profile:v','4','-pix_fmt','yuva444p10le',
         '-alpha_bits','16','-threads','5','-f','mov',str(path)]
    # stderr 留给调用方，避免在编码器失败时阻塞。严禁覆盖已有文件。
    with subprocess.Popen(cmd,stdin=subprocess.PIPE,
                          creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)) as p:
        try:
            for i in range(count):
                if i:
                    img=frame(i)
                if img.size!=(w,h) or img.mode!='RGBA':
                    raise ValueError('动态贴纸帧大小或通道变化')
                p.stdin.write(img.tobytes())
        finally:
            p.stdin.close()
        if p.wait()!=0:
            raise RuntimeError('透明贴纸渲染失败，请检查 FFmpeg 是否支持 prores_ks')
    return w,h


class Conversion:
    def __init__(self, job):
        self.w,self.h=num(job['width']),num(job['height'])
        self.rate=Fraction(str(job['fps'])).limit_denominator(100000)
        if not (1<=self.rate<=240 and 0<self.w<=16384 and 0<self.h<=16384):
            raise ValueError('画布或帧率无效')
        self.fps=float(self.rate)
        # 与导出器保留同一组路径字面值，尤其是 Windows 8.3 短账户名。
        self.root=Path(job['mediaDir']).absolute()
        self.root.mkdir(parents=True,exist_ok=True)
        self.ffmpeg=job.get('ffmpeg','ffmpeg')
        self.fit=min(self.w/1080,self.h/1920)
        self.segments=[]
        self.warnings=[]

    def run(self, items):
        for item in items:
            if item['component'] not in COMPONENTS:
                raise ValueError('缺少组件转换器 '+str(item['component']))
        for item in items:
            n=len(self.segments)
            self.item=item
            self.title=item['component']
            self.start=num(item['start'])
            self.duration=num(item['duration'])
            self.source=num(item.get('sourceStart',0))
            self.speed=num(item.get('speed',1))
            self.x=num(item.get('x',self.w/2))
            self.y=num(item.get('y',self.h/2))
            self.size=num(item.get('scale',1))
            self.angle=num(item.get('rotation',0))
            self.opacity=clip(num(item.get('opacity',1)))
            if min(self.start,self.source)<0 or min(self.speed,self.size,self.duration)<=0:
                raise ValueError('组件时间、速度或缩放无效')
            self.draw(item['props'])
            if n==len(self.segments):
                self.warnings.append(str(item['id'])+' '+self.title+' 当前没有可见内容，未放入草稿。')
        return dict(segments=self.segments,warnings=self.warnings)

    def base(self, kind, name, layer):
        mode='文字' if kind=='text' else '图形'
        suffix=(' '+str(layer+1)) if layer>0 else ''
        return dict(type=kind,name=name,track=(self.item.get('track') or '包装')+'·'+mode+suffix,
                    z=self.item.get('z',0)+(10 if kind=='text' else 0)+layer,
                    start=self.start,duration=self.duration)

    def transform(self, seg, x, y, angle=0, motion=None, end=None):
        # 组件内时间为秒；关键帧始终相对剪映片段起点。裁过头的组件从当前状态开始。
        basis=self.fit*self.size
        def pose(t):
            px,py,zoom,alpha=motion(t) if motion else (x,y,1,1)
            u,v=xy(self.x,self.y,self.angle,(px-540)*basis,(py-960)*basis)
            return dict(x=round(u,6),y=round(v,6),scale=max(.001,round(self.size*zoom,7)),
                        opacity=round(clip(self.opacity*alpha),6))
        seg.update(pose(self.source),rotation=self.angle+angle)
        if motion:
            length=seg['duration']
            if end is not None:
                length=min(length,max(0,(end-self.source)/self.speed))
            # 图形动画按时间线采样。保留首次落稳的采样，删除静止期间多余帧。
            points=[(0,pose(self.source))]
            for i in range(1,math.ceil(length*self.fps)+1):
                t=min(length,i/self.fps)
                if round(t*1e6)<=round(points[-1][0]*1e6):
                    continue
                val=pose(self.source+t*self.speed)
                if len(points)>1 and points[-1][1]==val==points[-2][1]:
                    points[-1]=(t,val)
                else:
                    points.append((t,val))
            keys=[k for k in points[0][1] if any(p[k]!=points[0][1][k] for _,p in points[1:])]
            if keys:
                seg['keyframes']=[dict(time=t,**{k:p[k] for k in keys}) for t,p in points]
        self.segments.append(seg)

    def text(self, s,x,y,px,fill=WHITE,stroke=DARK,sw=5,layer=0,*,angle=0,motion=None,end=None,**styles):
        if not s or not s.strip():
            return
        seg=self.base('text',s,layer)
        seg.update(text=s,fontSize=px*self.fit,color=fill,strokeColor=stroke,
                   strokeWidth=sw*self.fit,bold=True,**styles)
        self.transform(seg,x,y,angle,motion,end)

    def sticker(self, name, x,y,img,layer=0,*,angle=0,motion=None,end=None,until=None):
        if until is not None and (until-self.source)/self.speed<.000001:
            return
        video=callable(img)
        seg=self.base('video' if video else 'photo',name,layer)
        if until is not None:
            seg['duration']=min(seg['duration'],(until-self.source)/self.speed)
        ext='.mov' if video else '.png'
        path=self.root/('oc_'+self.title+'_'+uuid.uuid4().hex[:12]+ext)
        if video:
            count=max(1,math.ceil(seg['duration']*self.fps-1e-8))
            w,h=encode(path,self.ffmpeg,self.rate,count,lambda i:img(self.source+i*self.speed/self.fps))
            seg.update(mediaDuration=count/self.fps,volume=0)
        else:
            w,h=img.size
            with path.open('xb') as f:
                img.save(f,format='PNG')
        seg.update(path=str(path),width=w,height=h,displayWidth=w*self.fit,
                   sourceStart=0,sourceDuration=seg['duration'],speed=1)
        self.transform(seg,x,y,angle,motion,end)
        return seg

    def draw(self,p):
        kind=self.title
        title=p.get('title','').strip()
        X=num(p.get('x',540))
        Y=num(p.get('y',1500))
        col=lambda default:color(p.get('color'),default)
        if 'title' in p and not title and kind not in ('soft-note','sleep-steps'):
            return
        if kind=='hook-label':
            w=min(952,width(title,84)+92)
            self.sticker('题签底色',X,Y,label_box(w,172,col('#fedd00')))
            self.text(title,X,Y-5,fit(title,84,w-80),'#090708','#090708',1)
        elif kind=='focus-sub':
            emph=p.get('emphasis','')
            px=60*min(1,923/max(1,width(title,60)+(width(emph,7) if emph in title else 0)))
            self.text(title,X,Y-2,px,WHITE,'#050307',5.8,
                      highlight=emph,highlightColor=col('#f6db18'),shadowColor='#050307',shadowDistance=3)
        elif kind=='price-pop':
            px=fit(title,129,605)
            w=width(title,px)
            zoom=lambda s:at([.02,.89,1.35,1.13,.89,.94,1.03,1.04,1,.99,1],30*s)
            self.text(title,X,Y,px,WHITE,col('#3132eb'),5.5,angle=-4,
                      motion=lambda s:(X,Y,zoom(s),1),end=10/30,shadowColor='#1e24bc',shadowDistance=10)
            for i,(dx,dy,angle,m) in enumerate([(-w*.5+7,67,-143,1.03),(w*.5-68,-54,8,.93)]):
                def pose(s):
                    q=zoom(s)
                    a=clip((30*s-1)/4)
                    return (*xy(X,Y,-4,dx*q,dy*q),q*a*m,clip(a*10))
                self.sticker('回弹光边'+str(i+1),X,Y,burst('#fff000'),i,angle=angle-4,motion=pose,end=10/30)
        elif kind=='deal-drop':
            px=min(116,756/len(title))
            def fall(s):
                t=30*s
                return (X,Y+at([-49,-54,-34,-5,9,3,0],t),at([.88,.91,.99,1.05,.98,1],t),clip(.54+t*.5))
            self.text(title,X,Y,px,col('#ff6015'),WHITE,6,motion=fall,end=.2,
                      italic=True,shadowColor='#bc5d12',shadowDistance=8)
            u=X+px*len(title)/2+22
            self.sticker('落字强调线',u,Y-30,accent([-51,-4],'#ffae41','#fffdec'),
                         motion=lambda s:(u,Y-30,back((30*s-4)/5),clip(s*30-4)),end=.3)
        elif kind=='impact-hit':
            px=fit(title,143,556)
            self.sticker('放射暗角',540,960,impact)
            def strike(s):
                t=s*30
                return (X+at([14,-7,4,-1,0],t),Y,at([1.68,1.28,1.08,.9,1.02,1],t),.58+.42*clip(t))
            self.text(title,X,Y,px,col('#ff0b03'),'#030103',7,motion=strike,end=5/30,
                      shadowColor='#030103',shadowDistance=11)
        elif kind=='twin-cannons':
            for i,side in enumerate([-1,1]):
                angle=side*-33
                def lift(s):
                    t=s*30
                    y=1680+170*(1-back((t+1)/5))+330*clip((t-38)/7)**2
                    return (*xy(540+492*side,y,angle,0,146),1,1)
                self.sticker(['左礼炮','右礼炮'][i],540,1680,cannon(),i,angle=angle,
                             motion=lift,until=46/30)
            count=int(max(1,min(560,num(p.get('count',360)))))
            self.sticker('喷射彩纸',540,960,lambda s:confetti(s,count),2,until=1.7)
        elif kind=='brand-flare':
            px=fit(title,130,886)
            w=width(title,px)
            self.sticker('品牌光扫和下划线',X,Y,lambda s:brand_marks(s,w,px))
            self.text(title,X,Y,px,'#fffaf1',col('#ff2508'),8.5,
                      motion=lambda s:(X,Y,.34+.66*back((30*s+.3)/6),1),end=.2,
                      italic=True,shadowColor='#ffdb2a',shadowDistance=7)
        elif kind=='ice-type':
            px=min(97,794/len(title))
            w=px*len(title)
            self.sticker('蓝色爆花',X-w/2+24,Y-37,burst('#477cec'),angle=-33,
                         motion=lambda s:(X-w/2+24,Y-37,.86,1))
            self.text(title,X,Y,px,col('#3f8afc'),'#22427b',5,shadowColor='#0d235d',shadowDistance=7,
                      motion=lambda s:(X,Y-40*(1-clip((30*s-1)/5)),.07+.93*back((30*s+.6)/3),1),end=.2)
            self.text('!',X+w/2+43,Y-14,px,'#d2eeff','#123161',4,1,angle=12)
        elif kind=='guide-arrow':
            angle=num(p.get('angle',45))
            def glide(s):
                return (*xy(X,Y,angle,21*sin(30*s*.42),0),.49+.51*back((30*s+1)/5),1)
            self.sticker('指示箭头',X,Y,arrow(col('#0566ff')),angle=angle,motion=glide)
        elif kind=='gold-dust':
            count=int(max(1,min(560,num(p.get('count',75)))))
            self.sticker('金色光点',540,960,lambda s:dust(s,count))
        elif kind=='closing-ask':
            px=min(117,790/len(title))
            w=px*len(title)
            self.sticker('收尾流光',X,Y,lambda s:exit_glints(s,w,px),angle=-9)
            self.text(title,X,Y,px,WHITE,col('#f13404'),6,angle=-9,
                      motion=lambda s:(*xy(X,Y,-9,-1050*(1-ease((30*s+.2)/7)),0),1,1),
                      end=7/30,shadowColor='#bd2700',shadowDistance=6)
        elif kind=='air-lines':
            for i in range(3):
                def rise(s):
                    q=(s+.2*i)%1
                    return (X-137+134*i,Y+40*sin(i)-235*q,1,.85*sin(q*pi))
                self.sticker('透气流线'+str(i+1),X,Y,breeze(col('#5fc4ff')),i,motion=rise)
        elif kind=='compare-vs':
            for i,(s,x,y,size,limit,c) in enumerate([
                    (p['left'],241,Y,68,386,WHITE),('VS',540,Y,102,157,WHITE),
                    (p['brand'],839,Y-39,66,382,col('#fedd00')),(p['right'],839,Y+36,65,382,WHITE)]):
                self.text(s,x,y,fit(s,size,limit),c,'#fd1736' if i==1 else DARK,6.5 if i==1 else 4.5,i)
        elif kind=='sleep-steps':
            s=p.get('line2','')
            w=min(882,max(430,max(width(title,57),width(s,57))+78))
            if s or title:
                self.sticker('双行题签底色',540,Y,label_box(w,184,col('#fad709')))
            self.text(title,540,Y-33,fit(title,55,w-50),'#111116','#111116',.5)
            self.text(s,540,Y+27,fit(s,55,w-50),'#111116','#111116',.5,1)
            step=p.get('step','')
            self.text(step,540,Y+146,fit(step,74,714),layer=2)
        elif kind=='split-cues':
            rx,ry=num(p['rx']),num(p['ry'])
            if not (0<rx<=540 and 0<ry<=960):
                raise ValueError('圈注尺寸无效')
            self.sticker('手绘圈',X,Y,lambda s:ring(s,rx,ry,col('#f2282e')))
            x2,y2=num(p['x2']),num(p['base'])-172
            seg=self.sticker('虚线箭头1',x2-195,y2,dashed,1)
            for i in (2,3):
                other=self.base('video','虚线箭头'+str(i),i)
                for k in ('path','width','height','displayWidth','speed','sourceStart','sourceDuration','mediaDuration','volume'):
                    other[k]=seg[k]
                self.transform(other,x2+(i-2)*195,y2)
        elif kind=='pad-check':
            for i,key in enumerate(('top','middle','bottom')):
                s=p.get(key,'')
                if not s.strip():
                    continue
                y=Y+(i-1)*num(p['gap'])
                def show(t):
                    return ease((t-.075*i)/.13)
                self.sticker('分区勾选'+str(i+1),X,y,check(col('#b4fd59')),i,
                             motion=lambda t:(X-20*(1-show(t)),y,1,show(t)),end=.075*i+.13)
                self.text(s,X+131,y+1,fit(s,65,172),'#fff9c1','#0c498f',5,i,
                          motion=lambda t:(X+131-20*(1-show(t)),y+1,1,show(t)),end=.075*i+.13)
        elif kind=='gap-marks':
            angle=num(p.get('angle',0))
            size=num(p.get('scale',1))
            def pulse(t):
                k=(.77+ease(t/.16)*.23)*size*(1+.056*sin(t*12))
                return (*xy(X,Y,angle,0,-80*k),k,1)
            self.sticker('缝隙提示线',X,Y,marks(col('#ffc45d')),angle=angle,motion=pulse)
        elif kind=='soft-note':
            for i,s in enumerate([title,p.get('line2','')]):
                self.text(s,540,Y+i*39,fit(s,30,926),col(WHITE),'#201d21',2,i)


def convert(job):
    return Conversion(job).run(job['items'])


if __name__=='__main__':
    data=json.loads(sys.stdin.buffer.read().decode('utf-8-sig'))
    result=convert(data)
    sys.stdout.buffer.write(json.dumps(result,ensure_ascii=False,allow_nan=False).encode('utf-8'))
