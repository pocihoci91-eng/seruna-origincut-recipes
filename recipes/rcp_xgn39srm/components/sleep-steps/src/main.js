import {defineScene} from 'origin-scene'
// 统一按 1080 × 1920 画布和秒采样。图形只标示已核实的画面，不带跟踪。
function extra(c,kind,t,p){
 const m=Math.min,pi=Math.PI,cl=x=>Math.max(0,m(1,x)),e=x=>1-(1-cl(x))**3
 const font=n=>{c.font='900 '+n+'px "Source Han Sans CN","Microsoft YaHei","Noto Sans CJK SC",sans-serif'}
 const tx=(s,x,y,n,w,fg,bg='#100f14',sw=9)=>{
    if(!s)return
    c.save();font(n);const size=m(1,w/Math.max(1,c.measureText(s).width))
    c.translate(x,y);c.scale(size,size)
    if(sw){c.lineWidth=sw;c.strokeStyle=bg;c.strokeText(s,0,0)}
    c.fillStyle=fg;c.fillText(s,0,0);c.restore()
 }
 const box=(x,y,w,h,r,b)=>{c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=b;c.fill()}
 const stroke=(col,w)=>{c.lineWidth=w;c.strokeStyle=col;c.stroke()}
 const line=(x,y,u,v,col,w)=>{c.beginPath();c.moveTo(x,y);c.lineTo(u,v);stroke(col,w)}
 c.save();c.lineJoin='round';c.lineCap='round';c.textBaseline='middle';c.textAlign='center'
 if(kind==='compare-vs'){
    tx(p.left,241,p.y,68,386,'white')
    tx('VS',540,p.y,102,157,'white','#FD1736',13)
    tx(p.brand,839,p.y-39,66,382,p.color)
    tx(p.right,839,p.y+36,65,382,'white')
 }else if(kind==='sleep-steps'){
    font(57);const w=m(882,Math.max(430,Math.max(c.measureText(p.title).width,c.measureText(p.line2).width)+78))
    box(540-w/2,p.y-92,w,184,30,p.color)
    tx(p.title,540,p.y-33,55,w-50,'#111116','#111116',1)
    tx(p.line2,540,p.y+27,55,w-50,'#111116','#111116',1)
    tx(p.step,540,p.y+146,74,714,'#fff')
 }else if(kind==='split-cues'){
    // 三支虚线上浮，红圈与箭头同拍，字幕另放分界位置。
    const q=t%1.12,b=e(q/.39),a=cl((1.12-q)/.32)
    c.globalAlpha=a
    c.beginPath()
    c.ellipse(p.x,p.y,p.rx,p.ry,-.12,-pi*.60,-pi*.60+b*2.14*pi)
    stroke(p.color,13)
    if(b>.92){
      c.beginPath();c.ellipse(p.x+6,p.y-10,p.rx+13,p.ry+5,-.16,-1.04,.78);stroke(p.color,5)
    }
    const top=p.base-344*b
    for(let i=-1;i<=1;i++){
      let x=p.x2+195*i
      for(let j=0;j<4;j++){
        let y=p.base-106*j
        if(y>top+54)line(x,y,x,Math.max(top+53,y-70),'#fff',18)
      }
      if(b>.18){
        c.beginPath();c.moveTo(x,top-14);c.lineTo(x-43,top+59);c.lineTo(x+43,top+59);c.closePath();c.fillStyle='white';c.fill()
      }
    }
 }else if(kind==='pad-check'){
   ;[p.top,p.middle,p.bottom].forEach((s,i)=>{
     if(!s)return
     const f=e((t-.075*i)/.13)
     c.save();c.globalAlpha=f;c.translate(p.x-20*(1-f),p.y+(i-1)*p.gap)
     c.beginPath();c.arc(0,0,33,0,pi*2);c.fillStyle=p.color;c.fill();stroke('#fff',3)
     c.beginPath();c.moveTo(-17,1);c.lineTo(-6,12);c.lineTo(16,-14);stroke('#12200d',9)
     const g=c.createLinearGradient(0,-20,0,28);g.addColorStop(0,'white');g.addColorStop(.7,'#fff9c1');g.addColorStop(1,'#ffd830')
     tx(s,131,1,65,172,g,'#0c498f',10)
     c.restore()
   })
 }else if(kind==='gap-marks'){
    c.translate(p.x,p.y);c.rotate(p.angle*pi/180)
    const s=(.77+e(t/.16)*.23)*p.scale*(1+.056*Math.sin(t*12))
    c.scale(s,s)
    for(let i=-2;i<3;i++){
      c.save();c.rotate(i*.47)
      let h=i===0?137:Math.abs(i)===1?115:101
      c.beginPath();c.moveTo(-8,-61);c.lineTo(-17,-h);c.lineTo(16,-h);c.lineTo(8,-61);c.closePath()
      stroke('#79310d',9);c.fillStyle=p.color;c.fill();c.restore()
    }
 }else if(kind==='soft-note'){
   tx(p.title,540,p.y,30,926,p.color,'#201d21',4)
   if(p.line2)tx(p.line2,540,p.y+39,30,926,p.color,'#201d21',4)
 }
 c.restore()
}

export default defineScene({
 apiVersion:3,background:'#00000000',
 setup({layers}){
  layers.canvas2d({id:'seruna',zIndex:0,render({context2d,frame}){
   extra(context2d,'sleep-steps',frame.time.sourceSeconds,frame.props)
  }})
 }
})
