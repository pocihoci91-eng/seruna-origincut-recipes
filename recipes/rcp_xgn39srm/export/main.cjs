'use strict';
const {packageDraft,registered,projects,runtime,inspectSequence}=require('./export.cjs');
const fs=require('node:fs'),p=require('node:path'),{execFileSync}=require('node:child_process');
const files=['export.cjs','origin.cjs','graphics.py','jianying.cjs','import.cmd','main.cjs','setup.cmd','start.cmd','README.md'];
const {listSequences}=require('./origin.cjs');
const tools=[
 {name:'seruna_check',description:'检查当前 OriginCut 项目已保存的时间线。project 填项目 ID、当前项目目录名或在本机登记的项目绝对路径。指定 sequenceId 可检查分轨源数据。不修改项目。',inputSchema:{type:'object',properties:{project:{type:'string'},sequenceId:{type:'string'}},required:['project'],additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false}},
 {name:'seruna_export',description:'用户要导出可逐项编辑的剪映草稿时调用。只读取已保存的指定时间线和项目内素材，在本机视频目录新建包含原素材的便携工程文件夹。不发往外部，不覆盖已有草稿。install=true 在剪映已退出时另导入本机。',inputSchema:{type:'object',properties:{project:{type:'string'},sequenceId:{type:'string'},fps:{type:'number',minimum:1,maximum:120},install:{type:'boolean'}},required:['project','sequenceId'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false}}
];
function call(name,a){
 const tool=tools.find(t=>t.name===name);
 if(!tool||!a||typeof a.project!=='string'||!a.project||Object.keys(a).some(k=>!Object.hasOwn(tool.inputSchema.properties,k)))throw Error('请指定工具和当前项目。');
 if((a.install!==undefined&&typeof a.install!=='boolean')||(a.fps!==undefined&&typeof a.fps!=='number'))throw Error('请检查帧率和导入选项。');
 const root=registered(a.project),sequences=listSequences(root);
 if(name==='seruna_check'&&!a.sequenceId)return sequences;
 if(!sequences.some(s=>s.id===a.sequenceId))throw Error('保存后先用 seruna_check 核对时间线 ID。');
 if(name==='seruna_export')return packageDraft(root,a.sequenceId,{fps:a.fps,install:a.install===true});
 const spec=inspectSequence(root,a.sequenceId);
 return {name:spec.name,seconds:spec.duration,width:spec.width,height:spec.height,segments:spec.segments.length,
  components:spec.graphics.length,tracks:[...new Set([...spec.segments,...spec.graphics].map(x=>x.track))],warnings:spec.warnings};
}
function serve(){
 const send=(id,result,error)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...(error?{error}:{result})})+'\n');
 require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity}).on('line',line=>{
  let req;
  try{req=JSON.parse(line)}catch{return send(null,null,{code:-32700,message:'JSON parse error'})}
  if(!req||!('id' in req))return;
  const {id,method,params}=req;
  switch(method){
   case 'initialize':return send(id,{protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(params?.protocolVersion)?params.protocolVersion:'2025-06-18',capabilities:{tools:{listChanged:false}},serverInfo:{name:'seruna-jianying',version:'1.2.0'}});
   case 'ping':return send(id,{});
   case 'tools/list':return send(id,{tools});
   case 'tools/call':
    try{const result=call(params.name,params.arguments);return send(id,{content:[{type:'text',text:JSON.stringify(result)}]})}
    catch(e){return send(id,{isError:true,content:[{type:'text',text:e.message}]})}
   default:return send(id,null,{code:-32601,message:'Method not found'});
  }
 });
}
function setup(clipboard){
 const {bun}=runtime(),base=p.join(process.env.LOCALAPPDATA,'SERUNA','Jianying','1.2');
 const dir=p.join(base,'export');
 fs.mkdirSync(dir,{recursive:true});
 for(const f of files){
  const src=p.join(__dirname,f),dest=p.join(dir,f);
  if(fs.existsSync(dest)){
   if(!fs.readFileSync(dest).equals(fs.readFileSync(src)))throw Error('本机此版本已有不同文件，未覆盖。'+f);
  }else fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL);
 }
 const config=JSON.stringify({mcpServers:{'seruna-jianying':{command:bun,args:['--no-install',p.join(dir,'main.cjs'),'--mcp']}}},null,2);
 const target=p.join(base,'OriginCut-MCP.json');
 fs.writeFileSync(target,config);
 console.log('已安装到 '+dir+'\n配置文件 '+target);
 if(clipboard){
  execFileSync(p.join(process.env.SystemRoot,'System32','clip.exe'),[],{input:Buffer.from(config,'utf16le'),windowsHide:true});
  console.log('已复制配置。打开 OriginCut 的 设置 → MCP 服务器 → 导入，粘贴 JSON，预览后确认导入，再启用 seruna-jianying 并新建对话。');
 }
}
async function cli(){
 const [op,rootArg,id,output,fps]=process.argv.slice(2);
 if(op==='--check'||op==='--deliver'){
  // Only stable OriginCut IDs and literal options are accepted from an agent.
  if(!/^prj_[A-Za-z0-9_-]+$/.test(rootArg||'')||(id!==undefined&&!/^seq_[A-Za-z0-9_-]+$/.test(id)))throw Error('请使用当前项目 ID 和时间线 ID。');
  if(op==='--check'){
   if(output!==undefined)throw Error('检查只接受项目 ID 和可选的时间线 ID。');
   console.log(JSON.stringify(call('seruna_check',{project:rootArg,sequenceId:id})));return;
  }
  if(!id||!['package','install'].includes(output)||process.argv.length>7||(fps!==undefined&&(!/^\d+(?:\.\d+)?$/.test(fps)||+fps<1||+fps>120)))throw Error('请指定时间线 ID、package 或 install 及可选帧率。');
  const args={project:rootArg,sequenceId:id,install:output==='install'};
  if(fps!==undefined)args.fps=Number(fps);
  console.log(JSON.stringify(call('seruna_export',args)));return;
 }
 if(op==='--mcp')return serve();
 if(op==='--setup'||op==='--setup-copy')return setup(op==='--setup-copy');
 if(op==='--list')return console.log(JSON.stringify(listSequences(rootArg)));
 if(op==='--export')return console.log(JSON.stringify(packageDraft(rootArg,id,{output,fps}),null,2));
 const rl=require('node:readline').createInterface({input:process.stdin,output:process.stdout});
 const ask=q=>new Promise(resolve=>rl.question(q,s=>resolve(s.trim())));
 async function pick(list,label,fmt){
  if(!list.length)throw Error('没有可选的'+label+'。请先在 OriginCut 打开并保存工程。');
  list.forEach((e,i)=>console.log('  '+(i+1)+'   '+fmt(e)));
  const index=Number(await ask('请输入'+label+'编号，按回车选择 1  > ')||'1')-1;
  if(!list[index])throw Error('无效编号。');
  return list[index];
 }
 try{
  console.log('SERUNA    /    导出剪映逐项编辑工程\n请先保存时间线。导出会复制完整原素材，之后可将整个工程包拷给同事。\n');
  const root=op&&op!=='--pick'?p.resolve(op):registered((await pick(projects(),'工程',x=>x.cachedDisplayName+'   '+x.canonicalPath)).projectId);
  const seq=await pick(listSequences(root),'时间线',s=>s.name+'   版本 '+s.revision);
  const spec=inspectSequence(root,seq.id);
  console.log(spec.name+'   '+spec.width+' × '+spec.height+'   '+spec.duration.toFixed(2)+' 秒   源片段 '+spec.segments.length+'   配方组件 '+spec.graphics.length);
  for(const w of [...new Set(spec.warnings)].slice(0,8))console.log('提醒   '+w);
  const rate=Number(await ask('帧率，按回车使用 '+spec.fps+'  > ')||spec.fps);
  const choice=await ask('回车导出并尝试导入本机剪映，输入 2 仅打包，输入 q 取消  > ');
  if(!['','1','2'].includes(choice))return;
  const result=packageDraft(root,seq.id,{install:choice!=='2',fps:rate,progress:console.log});
  console.log('\n完成 '+result.tracks+' 轨 '+result.segments+' 段\n'+result.folder);
  if(result.installed||result.importTip)console.log(result.installed||result.importTip);
  if(result.warnings.length)console.log('请核对文件夹里的导出报告。');
  require('node:child_process').spawn(p.join(process.env.SystemRoot,'explorer.exe'),[result.folder],{stdio:'ignore',detached:true}).unref();
 }finally{rl.close()}
}
if(require.main===module)cli().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={call};

