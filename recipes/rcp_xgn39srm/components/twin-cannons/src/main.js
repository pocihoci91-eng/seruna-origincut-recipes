import {defineScene} from 'origin-scene'
// SERUNA 竖屏包装。坐标以 1080×1920 为准，所有动画按秒独立采样。
// Back.Out 与 Bounce.Out 的等价变换来自 tween.js, MIT。见 LICENSE-Tween.txt
function draw(c,kind,sec,p={}){
 const t=sec*30,cl=x=>Math.max(0,Math.min(1,x)),ease=x=>1-(1-cl(x))**3
 function back(x){x=cl(x)-1;return 1+x*x*(2.70158*x+1.70158)}
 function bounce(x){x=cl(x)*2.75;if(x<1)return x*x;if(x<2)return (x-1.5)**2+.75;if(x<2.5)return (x-2.25)**2+.9375;return (x-2.625)**2+.984375}
 const at=(a,q)=>{let x=Math.max(0,Math.min(q,a.length-1)),i=Math.floor(x);return a[i]+((a[i+1]??a[i])-a[i])*(x-i)}
 const sin=Math.sin,cos=Math.cos,pi=Math.PI
 let state=173;const rand=()=>{state=(1664525*state+1013904223)>>>0;return state/4294967296}
 const S=()=>c.save(),R=()=>c.restore(),move=(x,y)=>c.translate(x,y),rot=a=>c.rotate(a*pi/180),sc=(a,b=a)=>c.scale(a,b)
 const poly=(a,color,s,w=1)=>{c.beginPath();for(let i=0;i<a.length;i+=2)i?c.lineTo(a[i],a[i+1]):c.moveTo(a[i],a[i+1]);c.closePath();c.fillStyle=color;c.fill();if(s){c.lineWidth=w;c.strokeStyle=s;c.stroke()}}
 const grad=(y1,y2,...a)=>{let g=c.createLinearGradient(0,y1,0,y2);a.forEach((k,i)=>g.addColorStop(i/(a.length-1),k));return g}
 const font=(sz,h=true)=>{c.font=(h?'900 ':'700 ')+sz+'px "SCBlack","Source Han Sans CN","Microsoft YaHei","Noto Sans CJK SC",sans-serif'}
 const width=a=>c.measureText(a).width
 const outline=(a,col,w,x=0,y=0)=>{c.strokeStyle=col;c.lineWidth=w;c.strokeText(a,x,y)}
 const face=(a,col,x=0,y=0)=>{c.fillStyle=col;c.fillText(a,x,y)}
 const fit=(a,m)=>sc(Math.min(1,m/Math.max(width(a),1)),1)
 function shine(x,y,r,clr='#fff9b7'){
   if(!(r>.1))return;S();move(x,y);let g=c.createRadialGradient(0,0,0,0,0,1.2*r)
   g.addColorStop(0,'#ffffff');g.addColorStop(.3,'#ffffee88');g.addColorStop(1,'#ffedb000');c.fillStyle=g;c.fillRect(-1.2*r,-1.2*r,r*2.4,r*2.4)
   for(let n=0;n<4;n++){rot(90);poly([0,0,-r*.09,-r*.11,0,-r,r*.09,-r*.11],clr)}
   R()
 }
 function marks(x,y,s,cl1='#ffe830',cl2='white'){
  S();move(x,y);sc(s)
  for(const a of [-32,2,34]){S();rot(a);poly([0,-4,68,-11,70,8,0,3],cl2,cl1,4);R()}
  R()
 }
 function rays(x,y,ang,sz,col){
  S();move(x,y);rot(ang);sc(sz);c.beginPath();c.moveTo(-72,-19);c.quadraticCurveTo(-24,-22,-34,-66);c.quadraticCurveTo(-6,-29,25,-70);c.quadraticCurveTo(21,-29,62,-43);c.quadraticCurveTo(31,-21,41,4);c.quadraticCurveTo(25,-16,71,-55);c.quadraticCurveTo(22,-33,36,-89);c.quadraticCurveTo(0,-41,-49,-79);c.quadraticCurveTo(-22,-32,-72,-19);c.closePath();c.fillStyle=col;c.fill();c.lineWidth=1.6;c.strokeStyle='white';c.stroke();R()
 }
 function cannon(side){
  S();move(side<0?48:1032,1680+170*(1-back((t+1)/5))+330*cl((t-38)/7)**2);rot(side* -33)
  poly([-95,0,95,0,73,345,-73,345],'#fff7a5','#ffb000',5)
  for(let i=0;i<4;i++)poly([-92+i*5,50+84*i,93-i*5,-14+84*i,91-i*5,32+84*i,-88+i*5,95+84*i],'#ff2a00')
  c.beginPath();c.ellipse(0,0,97,41,0,0,pi*2);c.fillStyle='#ffb300';c.fill();c.lineWidth=10;c.strokeStyle='#fffddb';c.stroke()
  c.beginPath();c.ellipse(0,1,76,28,0,0,pi*2);c.fillStyle='#ffd444';c.fill();shine(-38,3,44);R()
 }
 const str=(p.title||'').trim(), X=p.x??540,Y=p.y??1500
 if('title' in p&&!str)return;S();c.lineJoin='round';c.lineCap='round';c.textAlign='center';c.textBaseline='middle'
 if(kind==='hook-label'){
   move(X,Y);font(84);let w=Math.min(952,width(str)+92);c.fillStyle=p.color||'#ffdf00'
   c.beginPath();c.roundRect(-w/2,-86,w,172,30);c.fill();fit(str,w-80);outline(str,'#090708',2,0,-5);face(str,'#090708',0,-5)
 } else if(kind==='focus-sub'){
   let emph=p.emphasis||'',j=emph?str.indexOf(emph):-1, chunks=j<0?[[str,false]]:[[str.slice(0,j),false],[emph,true],[str.slice(j+emph.length),false]]
   font(60);let widths=chunks.map(([a,k])=>{font(k?67:60);return width(a)}),len=widths.reduce((a,b)=>a+b,0)
   move(X,Y);sc(Math.min(1,924/(len+1)),1);let x=-len/2
   for(let pass=0;pass<3;pass++){x=-len/2
    chunks.forEach(([a,k],i)=>{font(k?67:60);let u=x+widths[i]/2; x+=widths[i];if(!a)return
      if(!pass)outline(a,'#050307',12,u,2);else if(pass===1)outline(a,'#050307',11,u,-2);else face(a,k?(p.color||'#ffe000'):'white',u,-2)})}
 } else if(kind==='price-pop'){
   move(X,Y);rot(-4);font(129);let q=at([.02,.89,1.35,1.13,.89,.94,1.03,1.04,1,.99,1],t)
   sc(q*Math.min(1,605/Math.max(1,width(str))),q*1.08)
   const w=width(str)/2
   rays(-w+7,67,-143,cl((t-1)/4)*1.03,'#fff000');rays(w-68,-54,8,cl((t-1)/4)*.93,'#fff000')
   for(let i=13;i>0;i-=3)outline(str,i<6?'#354dff':'#1e24bc',13,i*.7,i)
   outline(str,p.color||'#3132eb',11);outline(str,'#fff',1.6);face(str,grad(-64,60,'#fff','#fff','#e8f4ff'))
 } else if(kind==='deal-drop'){
   move(X,Y);let chars=Array.from(str),step=Math.min(2,11/chars.length),u=Math.min(116,756/chars.length)
   font(u);c.transform(1,0,-.13,1,0,0)
   chars.forEach((a,i)=>{let k=t-i*step;if(k<0)return;S();move((i-(chars.length-1)/2)*u,at([-49,-54,-34,-5,9,3,0],k))
    c.globalAlpha=cl(.54+k*.5);sc(1,.88+.12*bounce(k/5))
    outline(a,'#bc5d12',14,3,9);outline(a,'#ffcd68',13,1,7);outline(a,'white',12)
    outline(a,p.color||'#ff6416',1.3);face(a,grad(-50,49,'#ff8e32',p.color||'#ff6015','#f7500c'));R()})
   if(t>4){S();move(chars.length*u/2+22,-30);sc(back((t-4)/5));for(const a of [-51,-4]){S();rot(a);poly([0,-5,63,-12,65,10,0,5],'#fffdec','#ffae41',3);R()}R()}
 } else if(kind==='twin-cannons'){
   if(t<46){cannon(-1);cannon(1)}
   for(let i=0;i<(p.count||360);i++){
     const side=i%2?1:-1,tau=sec-rand()*.21,v=2380+rand()*1360,vx=140+rand()*940
     const x=(side>0?58:1022)+side*vx*(1-Math.exp(-tau*1.87))/1.87+29*sin(i+tau*10)
     let y=1660-v*tau+2070*tau*tau, w=4+rand()*7,h=6+rand()*18,ang=rand()*360+tau*(520+rand()*250)
     const tone=['#ff2600','#ffcc04','#fff4a7','#fffdf0','#ff7600','#ffeb45'][i%6]
     if(tau<0||x< -33||x>1113||y>1950||y< -40)continue
     S();move(x,y);rot(ang);sc(.18+.82*Math.abs(cos(i+tau*11)),1)
     c.globalAlpha=(.94-.31*cl(1-Math.abs(x-540)/225))*cl((1.7-sec)*5)
     poly([-w,-h,w,-h*.77,w*.64,h,-w*.82,h*.68],tone)
     if(i%3===0)poly([-w,-h,w,-h*.77,-w*.82,h*.68],'#ffffff78')
     R()
   }
 } else if(kind==='gold-dust'){
   for(let i=0;i<(p.count||75);i++){
    let x=rand()*1080+31*sin(sec*3+i),y=(rand()*2200+(275+rand()*320)*sec)%2200-126
    const r=rand()*10+3,phase=rand()*7+sec*(3+rand()*4)
    S();move(x,y);c.globalAlpha=(Math.abs(x-540)<238&&y>125&&y<1030?.25:.83)*cl((t+2)/5)
    if(i%6===1){shine(0,0,Math.max(0,sin(phase))**6*76,'#ffffff')}
    else{rot(20*i+sec*106);sc(.15+.85*Math.abs(sin(phase)),1);c.beginPath();c.ellipse(0,0,r*.8,r,0,0,pi*2);c.fillStyle=grad(-r,r,'#fff8a5','#da8922','#fff1b8','#dc7c18');c.fill();if(r>9)shine(1,-3,r*.6)}
    R()
   }
 } else if(kind==='impact-hit'){
   let dark=c.createRadialGradient(540,920,395,540,920,1120);dark.addColorStop(0,'#00000000');dark.addColorStop(.49,'#00000023');dark.addColorStop(1,'#000000d8');c.fillStyle=dark;c.fillRect(0,0,1080,1920)
   for(let i=0;i<86;i++){let a=rand()*pi*2,xx=cos(a)*690,yy=sin(a)*1220,b=rand()*.22+.54+.1*ease(t/10),w=rand()*9
     S();move(540,950);c.globalAlpha=.23+.5*(1-cl(t/9));poly([xx-w,yy-w,xx+w,yy+w,xx*b,yy*b],'#090409');R()}
   move(X+at([14,-7,4,-1,0],t),Y);let z=at([1.68,1.28,1.08,.9,1.02,1],t)
   c.globalAlpha=.58+.42*cl(t);sc(z);font(143);fit(str,556);const w=width(str)
   outline(str,'#030103',16,9,14);outline(str,'#030103',14);outline(str,'#ffdad0',2);face(str,grad(-69,66,p.color||'#ff0b03','#ff7266','#ffe5e3','#ffffff'))
   for(let i=0;i<5;i++){
    S();move((i/4-.5)*w,rand()*60-20);rot(i%2?-29:45)
    poly([-59,-1,-13,-4,6,7,58,-5,9,13,-15,0],'#080406')
    R()
   }
   for(let i=0;i<16;i++){let x=rand(),r=cl(t/6);S();move((i%2?1:-1)*(w/2+x*76+r*42),-90+rand()*180);rot(i*151);sc((1-.7*cl(t/14))*(1+x));poly([0,0,12,-3,29,8,12,3],'#090406');R()}
 } else if(kind==='ice-type'){
   let chars=Array.from(str),u=Math.min(97,794/chars.length)
   move(X,Y);rays(-chars.length*u/2+24,-37,-33,.86,'#477cec');font(u)
   chars.forEach((a,i)=>{let k=t-i*.48;if(k<0)return;S();move((i-(chars.length-1)/2)*u,(i%2?1:-1)*48*(1-cl((k-1)/5)))
    sc(1,.07+.93*back((k+.6)/3));outline(a,'#0d235d',10,1,8);outline(a,'#22427b',8);outline(a,'#8fc2ff',4)
    face(a,grad(-45,38,p.color||'#3f8afc','#a5caff','white'));R()})
   S();move(chars.length*u/2+43,-14);rot(12);outline('!', '#123161',8);face('!', '#d2eeff');R()
 } else if(kind==='brand-flare'){
   move(X,Y);let u=Math.min(130,Math.round(901/(str.replace(/[A-Z]/g,'').length+(str.match(/[A-Z]/g)||[]).length*.7)))
   font(u);let w=width(str)
   const main=p.color||'#ff2508'
   if(t<10){S();c.globalAlpha=.53*(1-cl(t/10));for(let i=0;i<15;i++){let off=(rand()-.5)*u;c.fillStyle=i%2?'#ff2000':'#ffb318';c.fillRect(-575,off,1150,rand()*9+2)}R()}
   let q=.34+.66*back((t+.3)/6);sc(q*Math.min(1,886/w),q)
   c.transform(1,0,-.105,1,0,0)
   outline(str,'#ad2314',21,1,6);outline(str,'#ffea31',25);outline(str,main,17);outline(str,'#fffbf7',2);face(str,grad(-u*.5,u*.5,'#fff','#fff','#fff5d9'))
   S();move(-w*.51,.62*u);sc(ease((t-2)/6),1)
   c.beginPath();c.moveTo(0,18);c.quadraticCurveTo(w*.31,-28,w*1.025,12);c.quadraticCurveTo(w*.56,-5,18,32);c.quadraticCurveTo(-9,34,0,18);c.fillStyle=grad(-7,28,'#ffb000','#ff2100');c.fill();R()
   for(let i=0;i<3;i++){let f=cl((t-i*7)/14);shine((i===0?-.34:i===1?.42:-.11)*w,-u*.54,32*sin(f*pi),'#ffffda')}
 } else if(kind==='guide-arrow'){
   move(X,Y);rot(p.angle??45);move(21*sin(t*.42),0);sc(.49+.51*back((t+1)/5))
   for(let i=0;i<3;i++){S();move(-i*29,0);poly([-86,-28,-72,-28,-72,28,-86,28],'white',p.color||'#0064f9',5);R()}
   poly([-58,-28,37,-28,37,-65,133,0,37,65,37,28,-58,28],'white',p.color||'#0566ff',6)
 } else if(kind==='air-lines'){
   for(let i=0;i<3;i++){S();move(X-137+i*134,Y+40*sin(i));const phase=((t+6*i)%30)/30
     c.globalAlpha=.85*sin(phase*pi);move(0,-235*phase)
     for(let k=0;k<2;k++){
      c.beginPath();c.moveTo(0,122);c.bezierCurveTo(-65,37,66,-18,0,-122);c.lineWidth=k?8:16;c.strokeStyle=k?'#f9ffff':p.color||'#5fc4ff';c.stroke()
     }
     poly([-14,-139,-29,-87,19,-103],'#fdffff',p.color||'#5fc4ff',6);R()}
 } else if(kind==='closing-ask'){
   const s=Array.from(str),a=Math.min(117,790/s.length)
   move(X,Y);rot(-9)
   const dx=-1050*(1-ease((t+.2)/7))
   if(t<7){S();c.globalAlpha=.55*(1-ease(t/7));for(let i=0;i<26;i++){c.fillStyle=['#ff3b0c','#ffb656','#ffffea'][i%3];c.fillRect(-905+dx,(rand()-.5)*a,1220*rand()+100,5+rand()*12)}R()}
   move(dx,0);let w=s.length*a;marks(-w/2-18,0,-.85,'#ff3f0d')
   s.forEach((ch,i)=>{S();move((i-s.length/2+.5)*a,0);let m=(i+.5)/s.length
    font(a);sc(1,.82+.58*m);outline(ch,'#bd2700',14,1,6);outline(ch,p.color||'#f13404',12);outline(ch,'#ffc14a',6);face(ch,'white');R()})
   shine(w/2-31,-69,45*Math.max(0,sin((t-5)*.19))**3)
 }
 R()
}

export default defineScene({
 apiVersion:3,background:'#00000000',
 setup({layers}){
  layers.canvas2d({id:'seruna',zIndex:0,render({context2d,frame}){
    draw(context2d,'twin-cannons',frame.time.sourceSeconds,frame.props)
  }})
 }
})
