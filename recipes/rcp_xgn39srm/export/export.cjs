'use strict';
// Only the saved OriginCut project is read. The package always goes to a new folder.
const fs=require('node:fs'), p=require('node:path'), os=require('node:os');
const {execFileSync}=require('node:child_process'),{randomUUID}=require('node:crypto');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const clean=s=>String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().slice(0,64).replace(/[ .]+$/,'');
const roots=()=>[process.env.SERUNA_OC_HOME,p.join(process.env.LOCALAPPDATA||os.homedir(),'Programs','OriginCut'),p.join(process.env.ProgramFiles||'C:/Program Files','OriginCut'),p.resolve(p.dirname(process.execPath),'../../..')].filter(Boolean);
function runtime(){
 for (const home of roots()) {
  const resources=p.join(home,'resources'),dir=p.join(resources,'private-runtime','win32-x64');
  const files={ffmpeg:p.join(dir,'ffmpeg','ffmpeg.exe'),ffprobe:p.join(dir,'ffmpeg','ffprobe.exe'),python:p.join(dir,'ai','python','python.exe'),bun:p.join(resources,'agent-bridges','win32-x64','bun-runtime.exe')};
  if(Object.values(files).every(f=>fs.existsSync(f)))return files;
 }
 throw Error('请检查 Windows 版 OriginCut 的安装位置。自选目录可设置 SERUNA_OC_HOME 指向 OriginCut.exe 所在目录。');
}
function projects(){
 const file=p.join(process.env.APPDATA,'@origincut','desktop','projects.v1.json');
 if(!fs.existsSync(file))return [];
 return read(file).entries.filter(x=>x.canonicalPath&&x.projectId&&x.availability!=='missing');
}
function registered(ref){
 const list=projects();
 const hit=list.filter(x=>[x.projectId,x.canonicalPath.replace(/\\/g,'/'),x.cachedDisplayName].includes(String(ref||'').replace(/\\/g,'/').replace(/\/$/,'')));
 if(hit.length!==1)throw Error('请用当前工程的 projectId 或完整项目目录。只能读取已在本机 OriginCut 打开的工程。');
 const root=hit[0].canonicalPath;
 if(read(p.join(root,'.origincut','head.json')).projectId!==hit[0].projectId)throw Error('登记项目与目录不匹配，请在 OriginCut 重新打开。');
 return root;
}
function run(exe,args,input,timeout=120000){
 try{return execFileSync(exe,args,{windowsHide:true,encoding:'utf8',input,timeout,maxBuffer:16*1024*1024,stdio:['pipe','pipe','pipe']})}
 catch(e){throw Error(p.basename(exe)+' 执行失败。'+String(e.stderr||e.message).slice(-700))}
}
function inspect(file,tools){
 const info=JSON.parse(run(tools.ffprobe,['-v','error','-protocol_whitelist','file','-show_streams','-show_format','-of','json',file]));
 const v=info.streams.find(x=>x.codec_type==='video'),a=info.streams.find(x=>x.codec_type==='audio');
 const rotated=v&&Math.abs(Number(v.side_data_list?.find(k=>k.rotation)?.rotation||v.tags?.rotate||0))%180===90;
 return {v,a,width:rotated?v.height:v?.width,height:rotated?v.width:v?.height,duration:+info.format.duration};
}
function timings(segments){
 const value=x=>'"'+String(x??'').replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
 return '\uFEFF'+[['轨道','类型','起点秒','时长秒','名称或文字','素材','源起点秒','变速','音量'],...segments.map(s=>[s.track,s.type,s.start.toFixed(6),s.duration.toFixed(6),s.text||s.name,s.path?p.basename(s.path):'',s.sourceStart,s.speed,s.volume])].map(row=>row.map(value).join(',')).join('\r\n')+'\r\n';
}
function copySources(root,spec,dir,tools){
 const cache=new Map(),files=new Map();let n=0;
 const base=fs.realpathSync.native(p.basename(root).toLowerCase()==='.origincut'?p.dirname(root):root);
 for (const seg of spec.segments){
  if(seg.type==='text')continue;
  const file=fs.realpathSync.native(seg.path),rel=p.relative(base,file);
  if(p.isAbsolute(rel)||/^\.\.(?:[\\/]|$)/.test(rel)||!fs.statSync(file).isFile())throw Error('素材应在工程内。请先在 OriginCut 整理并重链素材。');
  const ext=p.extname(file).toLowerCase();
  if(!/^\.(mp4|m4v|mov|mxf|avi|webm|mkv|mp3|m4a|aif|aiff|wav|flac|aac|ogg|opus|wma|png|bmp|jpe?g|gif|webp|tiff?|heic|avif|mts|m2ts|mpg|mpeg|wmv)$/.test(ext))throw Error('请先将素材转为常规本地媒体格式。'+p.basename(file));
  if(!cache.has(file))cache.set(file,inspect(file,tools));
  const meta=cache.get(file),audio=seg.type==='audio',selected=audio?meta.a:meta.v;
  if(!selected)throw Error('对应媒体流缺失。'+p.basename(file));
  const extract=audio&&(!['.wav','.mp3','.m4a','.flac','.aac'].includes(ext)||!!meta.v);
  const key=file+(extract?'|wav':'');
  if(!files.has(key)){
   const dest=p.join(dir,String(++n).padStart(4,'0')+'-'+clean(p.basename(file,ext)).slice(0,32)+(extract?'.wav':ext));
   if(extract)run(tools.ffmpeg,['-nostdin','-v','error','-n','-protocol_whitelist','file','-i',file,'-map','0:a:0','-vn','-c:a','pcm_s24le',dest],undefined,600000);
   else {
    const stat=fs.statSync(file);
    fs.copyFileSync(file,dest,fs.constants.COPYFILE_EXCL);
    if(stat.size!==fs.statSync(dest).size||stat.mtimeMs!==fs.statSync(file).mtimeMs)throw Error('复制时素材有变化，请重试。');
   }
   files.set(key,{dest,meta:extract?inspect(dest,tools):meta});
  }
  const pair=files.get(key);seg.path=pair.dest;
  if(!audio){
   seg.volume=0;seg.width=meta.width;seg.height=meta.height;
   if(ext==='.webm'&&(meta.v.tags?.alpha_mode||meta.v.tags?.ALPHA_MODE))throw Error('VP9 透明 WebM 在剪映可能变黑底。请用配方原组件或透明 ProRes 4444 MOV 替换后导出。');
  }
  if(seg.type!=='photo'){
   const duration=Number((audio?pair.meta.a:pair.meta.v)?.duration)||pair.meta.duration;
   if(duration>0){
    const needed=(seg.sourceStart||0)+(seg.sourceDuration??seg.duration*(seg.speed||1));
    if(needed>duration+0.041)throw Error('片段超出原素材时长，请重新链接。'+p.basename(file));
    if(needed>duration+0.000002){
     seg.sourceDuration=duration-(seg.sourceStart||0);seg.speed=seg.sourceDuration/seg.duration;
     spec.warnings.push(p.basename(file)+' 的尾帧按媒体实际长度对齐。');
    }
    seg.mediaDuration=duration;
   }
  }
 }
}
function inspectSequence(root,id,rate){
 const origin=require('./origin.cjs'),spec=origin.readSequence(root,id);
 spec.warnings=spec.warnings||[];spec.graphics=spec.graphics||[];
 if(rate!==undefined)spec.fps=Number(rate);
 if(!(spec.fps>=1&&spec.fps<=120))throw Error('帧率需要在 1–120 之间。');
 if(!spec.segments.length&&!spec.graphics.length)throw Error('没有可导出的片段。');
 return spec;
}
function packageDraft(root,id,{fps,output,install=false,progress=()=>{}}={}){
 if(p.basename(root).toLowerCase()==='.origincut')root=p.dirname(root);
 const tools=runtime(), head=()=>read(p.join(root,'.origincut','head.json')).documents;
 const before=head(),spec=inspectSequence(root,id,fps);
 const reference=h=>JSON.stringify([h.sequences[id],h.assetRegistry]);
 const rev=before.sequences[id].revision;
 const group=spec.segments.filter(s=>s.type==='video'||s.type==='photo'),flat=group.filter(s=>s.duration>=spec.duration*.96);
 if(!spec.graphics.length&&!spec.segments.some(s=>s.type==='text')&&flat.length>=2&&flat.length===group.length&&spec.segments.filter(s=>s.type==='audio'&&s.duration>=spec.duration*.96).length>=2)
  throw Error('时间线只有整片视频层和整段混音，无法还原内部贴纸或单个音效。请用原始分层时间线，或取回这版已有的逐项编辑工程包。');
 const base=p.resolve(output||p.join(os.homedir(),'Videos','SERUNA剪映工程'));
 fs.mkdirSync(base,{recursive:true});
 const name=(clean(spec.name)||'OriginCut')+' · 逐项编辑';
 let label=name,num=1;
 while(fs.existsSync(p.join(base,label)))label=name+' ('+(++num)+')';
 const dir=p.join(base,label),stage=p.join(base,'.doing-'+randomUUID().slice(0,12)),media=p.join(stage,'Media');
 fs.mkdirSync(stage);fs.mkdirSync(media);
 try{
  progress('整理原片、声音与时间点…');
  copySources(root,spec,media,tools);
  if(spec.graphics.length){
   progress('逐个生成独立图形和可编辑文字…');
   spec.warnings.push('配方动效按独立文字和透明素材重建，请复核字形、渐变、粒子与动画节奏。');
   const input={width:spec.width,height:spec.height,fps:spec.fps,mediaDir:media,ffmpeg:tools.ffmpeg,items:spec.graphics};
   const rendered=JSON.parse(run(tools.python,['-I','-B','-X','utf8',p.join(__dirname,'graphics.py')],Buffer.from(JSON.stringify(input),'utf8'),1200000));
   spec.segments.push(...rendered.segments);spec.warnings.push(...rendered.warnings);
  }
  if(reference(before)!==reference(head()))throw Error('这条时间线或项目素材刚刚发生改变。请等待保存完成再导出。');
  const cover=spec.segments.filter(s=>s.type==='video'||s.type==='photo').sort((a,b)=>a.start-b.start||a.z-b.z)[0];
  if(cover)run(tools.ffmpeg,['-v','error','-nostdin','-n','-protocol_whitelist','file',...(cover.type==='video'?['-ss',String(cover.sourceStart||0)]:[]),'-i',cover.path,'-frames:v','1','-vf','scale=360:640:force_original_aspect_ratio=decrease',p.join(stage,'draft_cover.jpg')]);
  if(!fs.existsSync(p.join(stage,'draft_cover.jpg')))run(tools.ffmpeg,['-nostdin','-v','error','-n','-f','lavfi','-i','color=c=0x143165:s=360x640','-frames:v','1',p.join(stage,'draft_cover.jpg')]);
  progress('核对各轨片段与媒体引用…');
  for(const s of spec.segments)if(s.path)s.path='Media/'+p.basename(s.path);
  const {draft,meta}=require('./jianying.cjs').writeDraft(stage,{...spec,name:label,relativePaths:true});
  const actual=read(p.join(stage,'draft_content.json')),count=actual.tracks.reduce((n,t)=>n+t.segments.length,0);
  if(count!==spec.segments.length||draft.id!==meta.draft_id||draft.id!==actual.id)throw Error('写入后段数或草稿 ID 不一致。');
  if(!fs.readFileSync(p.join(stage,'draft_content.json')).equals(fs.readFileSync(p.join(stage,'draft_info.json'))))throw Error('两个工程文件内容不同。');
  const linked=[...actual.materials.videos,...actual.materials.audios];
  for(const m of linked)if(!/^Media[\\/][^\\/]+$/i.test(m.path)||!(fs.statSync(p.join(stage,m.path)).size>0))throw Error('媒体引用失效。'+m.path);
  const totals={}; for(const s of spec.segments)totals[s.type]=(totals[s.type]||0)+1;
  const summary={name:label,revision:rev,fps:spec.fps,seconds:spec.duration,tracks:actual.tracks.length,segments:count,types:totals,components:spec.graphics.length,media:linked.length,warnings:[...new Set(spec.warnings)]};
  fs.writeFileSync(p.join(stage,'逐项定位.csv'),timings(spec.segments));
  fs.writeFileSync(p.join(stage,'导出报告.json'),JSON.stringify(summary,null,2));
  fs.copyFileSync(p.join(__dirname,'import.cmd'),p.join(stage,'导入本机剪映.cmd'));
  fs.writeFileSync(p.join(stage,'打开工程.txt'),'\uFEFF请保存并退出剪映专业版，再双击「导入本机剪映.cmd」。导入后到剪映首页打开本地草稿。异机请复制整个目录或先压缩再完整解压。工程包包含引用的完整原素材，分享前请确认使用范围。原生文字可改，透明素材可逐件移动、裁剪或替换，内部图案不能逐笔编辑。请复核字体、位置、音量、原片内已合成的内容与特殊效果。\r\n\r\n'+summary.warnings.join('\r\n'));
  if(fs.existsSync(dir))throw Error('同名目录刚被创建。请重新导出。');
  fs.renameSync(stage,dir);
  summary.folder=dir;
  if(install){
   progress('尝试添加到本机剪映草稿…');
   const cmd=p.join(dir,'导入本机剪映.cmd');
   try{
    execFileSync(p.join(process.env.SystemRoot,'System32','cscript.exe'),['//nologo','//E:JScript',cmd],{windowsHide:true,timeout:600000});
    summary.installed='已添加至剪映本地草稿。重名时导入为新副本。';
   }catch{summary.importTip='工程包已完成，尚未导入本机。请退出剪映后双击包内「导入本机剪映.cmd」。'}
  }
  return summary;
 }catch(e){throw Error(e.message+'\n本次未完成的文件留在 '+stage)}
}
module.exports={projects,registered,runtime,inspectSequence,packageDraft};

