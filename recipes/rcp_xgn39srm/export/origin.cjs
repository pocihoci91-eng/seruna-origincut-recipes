'use strict';
// Read a single committed OriginCut snapshot. No project source code is executed.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

const components = new Set([
  'hook-label','price-pop','deal-drop','impact-hit','twin-cannons','brand-flare',
  'ice-type','focus-sub','guide-arrow','gold-dust','closing-ask','air-lines',
  'compare-vs','sleep-steps','split-cues','pad-check','gap-marks','soft-note'
]);

function check(ok, why) { if (!ok) throw new Error(why); }
function positive(n, label) {
  check(Number.isFinite(n) && n > 0, label + '无效');
  return n;
}
function ticks(n, label, min = 0) {
  check(Number.isSafeInteger(n) && n >= min, label + '无效');
  return n;
}
function record(x) {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}
function rational(q) {
  const value = Number(q?.numerator) / positive(Number(q?.denominator), '时间分母');
  check(Number.isFinite(value), '时间分子无效');
  return value;
}
function own(obj, key) {
  return record(obj) && Object.hasOwn(obj, key) ? obj[key] : undefined;
}

function within(root, filename) {
  const rel = path.relative(root, filename);
  return rel && !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
}

// Resolve directories one by one. A link inside the project must never be a
// route to another user's files, including when it points back into the tree.
function fileIn(root, rel) {
  check(typeof rel === 'string' && rel, '缺少项目相对路径');
  const parts = rel.split(/[\\/]/);
  check(parts.every(part => part && !/[. ]$|[<>:"|?*\x00-\x1f]/.test(part) &&
    !/^(?:con|prn|nul|aux|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part)), '不安全的项目路径 ' + rel);
  let current = root;
  for (const part of parts) {
    current = path.join(current, part);
    const stat = fs.lstatSync(current);
    check(!stat.isSymbolicLink(), '路径中含符号链接或目录联接，请改用项目内普通文件 ' + rel);
  }
  const real = fs.realpathSync.native(current);
  check(within(root, real) && path.relative(current, real) === '', '路径越出项目或经过链接 ' + rel);
  const info = fs.statSync(real);
  check(info.isFile(), '不是普通文件 ' + rel);
  return {path: real, size: info.size};
}

function openProject(project) {
  let root = path.resolve(project);
  if (path.basename(root).toLowerCase() === '.origincut') root = path.dirname(root);
  root = fs.realpathSync.native(root);
  function json(rel) {
    const file = fileIn(root, '.origincut/' + rel);
    check(file.size <= 128 * 1024 * 1024, '工程文档过大 ' + rel);
    return JSON.parse(fs.readFileSync(file.path, 'utf8').replace(/^\uFEFF/, ''));
  }
  const head = json('head.json');
  check(head.kind === 'project-head' && head.schemaVersion === 1 && record(head.documents?.sequences),
    '不支持的 OriginCut 项目索引，请选择含 .origincut 的工程目录');
  const {sequences, assetRegistry} = head.documents;
  function readRevision(dir, ref) {
    const revision = ticks(ref?.revision, '工程修订号', 1);
    const doc = json(dir + '/revisions/' + String(revision).padStart(8, '0') + '.json');
    check(doc.revision === revision && doc.projectId === head.projectId, '工程修订不匹配 ' + dir);
    if (ref.contentHash) {
      const hash = 'sha256:' + createHash('sha256').update(JSON.stringify(doc)).digest('hex');
      check(ref.contentHash === hash, '工程文件指纹不一致，请在 OriginCut 中保存并重试 ' + dir);
    }
    return doc;
  }
  function sequence(id) {
    check(typeof id === 'string' && /^seq_[a-z0-9_-]+$/i.test(id) && own(sequences, id), '找不到这条时间线 ' + id);
    const seq = readRevision('sequences/' + id, sequences[id]);
    check(seq.kind === 'sequence-document' && seq.sequenceId === id && seq.schemaVersion === 4,
      '不支持的时间线格式，请通过 OriginCut 打开并保存工程 ' + id);
    return seq;
  }
  function assets() {
    const reg = readRevision('assets', assetRegistry);
    check(reg.kind === 'asset-registry' && [1,2].includes(reg.schemaVersion) && record(reg.assets), '不支持的素材表格式');
    return reg.assets;
  }
  return {root, sequence, ids: Object.keys(sequences), assets};
}
function listSequences(project) {
  const p = openProject(project);
  return p.ids.map(id => {
    const {name, revision} = p.sequence(id);
    return {id, name, revision};
  });
}
function resolveMedia(root, asset) {
  check(asset?.path, '找不到素材，请在 OriginCut 中重新链接');
  const rel = asset.path;
  check(!asset.source && !path.win32.isAbsolute(rel) && !path.isAbsolute(rel) && !/^[a-z]:/i.test(rel),
    '外部素材请先拷入项目并在 OriginCut 中重新链接 ' + rel);
  check(!asset.availability || asset.availability === 'available', '素材未就绪，请先在 OriginCut 中恢复 ' + rel);
  const file = fileIn(root, rel);
  check(asset.fileSize === undefined || asset.fileSize === file.size, '素材已变化，请先在 OriginCut 刷新 ' + rel);
  return file.path;
}

// The visible timeMap window is relative to the complete map. Trimming an item
// retains all original segments, so the first source PTS is not its in-point.
function timeSlices(item, stream, rate, localStart, localEnd) {
  const map = item.timeMap;
  check(map?.window && Array.isArray(map.segments), '媒体缺少时间映射');
  const win = ticks(map.window.startTicks, '源窗口起点');
  check(map.window.durationTicks === item.timelineDuration, '媒体窗口与时间线时长不一致');
  const base = positive(rational(stream.timeBase), '素材时间基');
  const origin = stream.sourceStartPts ?? 0;
  const mediaDuration = positive((stream.sourceEndPts - origin) * base, '素材时长');
  let cursor = 0;
  const slices = [];
  for (const part of map.segments) {
    const len = ticks(part.durationTicks, '变速段时长', 1);
    const lo = Math.max(localStart + win, cursor);
    const hi = Math.min(localEnd + win, cursor + len);
    if (lo < hi) {
      if (part.kind === 'silence' && stream.kind === 'audio') {
        slices.push({silent:true});
      } else {
        check(part.kind === 'play' && part.sourceCurvePts?.length === 2,
          '暂不支持定格或曲线变速，请将该段单独渲染成媒体后重试');
        const [a,b] = part.sourceCurvePts.map(rational);
        check(b > a, '暂不支持倒放，请单独渲染该段后重试');
        const start = (a - origin + (lo - cursor) * (b - a) / len) * base;
        const sourceDuration = (hi - lo) * (b - a) / len * base;
        check(start >= -1e-6 && start + sourceDuration <= mediaDuration + 1e-6, '素材入出点超出有效范围');
        slices.push({
          lo:lo-win, hi:hi-win, mediaDuration, sourceStart:Math.max(0,start), sourceDuration,
          speed:positive((b - a) * base * rate / len, '播放速度')
        });
      }
    }
    cursor += len;
  }
  check(cursor >= win + localEnd && slices.length > 0, '变速段未覆盖媒体窗口');
  return slices;
}

function merge(a, b) {
  if (!record(a) || !record(b)) return b;
  const result = {...a};
  for (const [key,value] of Object.entries(b)) {
    check(!['__proto__','constructor','prototype'].includes(key), '无效样式字段');
    result[key] = merge(own(a,key),value);
  }
  return result;
}
function textInfo(item, seq, warn) {
  const runs = item.content?.runs;
  check(Array.isArray(runs) && runs.every(r => typeof r.text === 'string'), '没有可读取的文字内容');
  const text = runs.map(r => r.text).join('');
  check(text.trim(), '发现空文字，请在 OriginCut 补全或移除');
  let value = item.style?.value || {};
  if (item.style?.mode === 'preset') {
    const preset = own(seq.stylePresets, item.style.presetId);
    check(preset?.value, '找不到文字样式 ' + item.style.presetId);
    value = merge(preset.value, item.style.overrides || {});
  }
  const style = value.textStyle ?? value;
  const rgb = (col, alt) => /^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(col) ? col.slice(0,7) : alt;
  const result = {
    text, fontSize:style.font?.size ?? 48, bold:(style.font?.weight ?? 700) >= 600,
    color:rgb(style.fill?.color || style.fill?.stops?.[0]?.color, '#FFFFFF'),
    strokeColor:rgb(style.stroke?.color,'#000000'), strokeWidth:style.stroke?.width ?? 0
  };
  if (style.fill?.type && style.fill.type !== 'solid') warn('渐变文字采用首色');
  if (style.box?.backgroundColor && !style.box.backgroundColor.endsWith('00') ||
      style.decoration?.underline || style.decoration?.strikethrough || style.font?.style === 'italic' ||
      style.paragraph?.horizontalAlign && style.paragraph.horizontalAlign !== 'center' ||
      style.paragraph?.verticalAlign && style.paragraph.verticalAlign !== 'middle') {
    warn('文字底框、装饰或对齐方式需要在剪映复核');
  }
  const shadow = style.shadows?.find(s => s.enabled);
  if (shadow) {
    result.shadowColor = rgb(shadow.color, '#000000');
    result.shadowDistance = Math.hypot(...(shadow.offset ?? [0,0]));
  }
  const emphasis = runs.filter(r => r.text && r.styleOverrides?.fill?.color);
  if (emphasis.length) {
    const selected = emphasis[0];
    if (selected.text === text) result.color = rgb(selected.styleOverrides.fill.color, result.color);
    else {
      result.highlight = selected.text;
      result.highlightColor = rgb(selected.styleOverrides.fill.color,result.color);
    }
  }
  if (emphasis.length > 1 || runs.some(r => Object.keys(r.styleOverrides ?? {}).some(k => k !== 'fill')))
    warn('保留完整文字与首处颜色强调，多段局部样式需复核');
  if (item.presentation?.mode === 'timed' || runs.some(r => r.start !== undefined || r.end !== undefined))
    warn('逐字时间按整句可编辑字幕保留，逐字亮起效果需在剪映复核');
  return {data:result, placement:value.placement};
}

const positionKey = 'visual.layout.position', scaleKey = 'visual.transform.scale';
const angleKey = 'visual.transform.rotation', opacityKey = 'visual.opacity', sizeKey = 'visual.layout.size';
function interpolate(from, to, part) {
  const mode = from.interpolation || 'linear';
  let f = part;
  if (mode === 'hold') f = 0;
  else if (mode === 'equal-power') f = from.value <= to.value ? Math.sin(part*Math.PI/2) : 1-Math.cos(part*Math.PI/2);
  else if (mode !== 'linear') {
    check(mode.controlPoints?.length === 4, '无法识别关键帧曲线');
    const [x1,y1,x2,y2] = mode.controlPoints;
    const bezier = (t,a,b) => (3*t*(1-t))*((1-t)*a+t*b)+t*t*t;
    let left = 0, right = 1;
    for (let i = 0; i < 22; i++) {
      const t = (left+right)/2;
      if (bezier(t,x1,x2) < part) left = t;
      else right = t;
    }
    f = bezier((left+right)/2,y1,y2);
  }
  const mix = (a,b) => a + (b-a)*f;
  const a = from.value, b = to.value;
  return Array.isArray(a) ? a.map((v,i) => mix(v,b[i])) : mix(a,b);
}
function atTime(keys, t) {
  if (t <= keys[0].at) return keys[0].value;
  for (let i = 1; i < keys.length; i++) {
    if (t === keys[i].at) return keys[i].value;
    if (t < keys[i].at) return interpolate(keys[i-1],keys[i],(t-keys[i-1].at)/(keys[i].at-keys[i-1].at));
  }
  return keys[keys.length-1].value;
}
function animate(item, start, end, rate, allowed, compute, warn) {
  const events = Object.entries(item.animations || {});
  if (!events.length) return compute({});
  const offsets = new Set([start,end]);
  for (const [key,anim] of events) {
    check(allowed.includes(key), '暂不支持此项关键帧 ' + key);
    const ks = anim.keyframes;
    check(Array.isArray(ks) && ks.length, '无效关键帧 ' + key);
    let last = -1;
    for (let i=0; i<ks.length; i++) {
      const k = ks[i];
      check(ticks(k.at,'关键帧位置') > last, '关键帧时间乱序 ' + key);
      last = k.at;
      if (k.at >= start && k.at <= end) offsets.add(k.at);
      const next = ks[i+1];
      if (!next || next.at <= start || k.at >= end || !k.interpolation || k.interpolation === 'linear') continue;
      if (k.interpolation === 'hold') {
        if (next.at <= end) offsets.add(next.at-1);
      } else {
        warn('非线性动画转成分段线性关键帧');
        for (let j=1; j<16; j++) {
          const t = k.at+Math.round((next.at-k.at)*j/16);
          if (t > start && t < end) offsets.add(t);
        }
      }
    }
  }
  const frames = [...offsets].sort((a,b) => a-b).map(t => {
    const pose = compute(Object.fromEntries(events.map(([key,anim]) => [key,atTime(anim.keyframes,t)])));
    return {time:(t-start)/rate, pose};
  });
  const initial = frames[0].pose;
  const varied = ['x','y','scale','rotation','opacity','volume'].filter(k => frames.some(f => f.pose[k] !== initial[k]));
  if (!varied.length) return initial;
  const dedup = new Map();
  for (const {time,pose} of frames) {
    const frame = {time};
    for (const k of varied) frame[k] = pose[k];
    dedup.set(Math.round(time*1e6),frame);
  }
  return {...initial, keyframes:[...dedup.values()]};
}
function visualInfo(item, size, placement, canvas, lo, hi, warn) {
  const {width,height,rate} = canvas;
  const visual = item.visual || {}, layout = placement || visual.layout || {}, tr = visual.transform || {};
  const text = item.type === 'caption' || item.type === 'text';
  const generator = item.type === 'generator';
  check(!visual.maskId && !visual.stabilization && !item.stabilization, '蒙版或防抖无法直接还原，请先单独渲染此片段');
  check(!visual.blendMode || visual.blendMode === 'normal', '混合模式无法直接还原，请先单独渲染此片段');
  check(!visual.crop || visual.crop.sourceRect.join(',') === '0,0,1,1', '自定义裁剪请先单独渲染该片段后重试');
  if (layout.cornerRadii?.some(Boolean) || visual.outline || visual.dropShadow || visual.color)
    warn('画面的圆角、轮廓、阴影或调色需在剪映复核');
  if (generator) check(!tr.flipX && !tr.flipY && !Object.keys(item.animations || {}).length,
    '请用组件参数调整位置与角度，暂不支持组件外层翻转或关键帧');
  function pose(values) {
    const [x,y] = values[positionKey] ?? layout.position ?? [width/2,item.type==='caption'?height*.8:height/2];
    const [w,h] = values[sizeKey] ?? layout.size ?? [width,height];
    const [ax,ay] = layout.anchor ?? [.5,.5];
    const [fx,fy] = layout.fitAlignment ?? [.5,.5];
    const [sx,sy] = values[scaleKey] ?? tr.scale ?? [1,1];
    check(Math.abs(sx-sy) < 1e-6 && sx > 0, '不支持非等比缩放或零缩放');
    const rotation = values[angleKey] ?? tr.rotation ?? 0;
    const opacity = values[opacityKey] ?? visual.opacity ?? 1;
    let outputW=w, outputH=h, scale=sx;
    if (!text) {
      const sw = positive(size?.width ?? width,'素材宽度'), sh = positive(size?.height ?? height,'素材高度');
      if (!size) warn('缺少源画幅信息，位置按项目画幅估计');
      const fit = layout.fit ?? 'contain';
      if (fit === 'fill') check(Math.abs(w/sw-h/sh) < 1e-5, '不支持非等比拉伸');
      const ratio = fit === 'cover' ? Math.max(w/sw,h/sh) : Math.min(w/sw,h/sh);
      if (fit === 'cover' && (w<width || h<height) && Math.abs(w/sw-h/sh) > 1e-5)
        warn('小画框铺满时边缘裁切请在剪映复核');
      outputW = sw*ratio;
      outputH = sh*ratio;
      scale *= ratio/Math.min(width/sw,height/sh);
    }
    const dx = ((w-outputW)*fx + outputW/2 - w*ax)*sx*(tr.flipX?-1:1);
    const dy = ((h-outputH)*fy + outputH/2 - h*ay)*sy*(tr.flipY?-1:1);
    const theta = rotation*Math.PI/180;
    return {x:x+dx*Math.cos(theta)-dy*Math.sin(theta),y:y+dx*Math.sin(theta)+dy*Math.cos(theta),
      scale,rotation,opacity,flipX:!!tr.flipX,flipY:!!tr.flipY};
  }
  return animate(item,lo,hi,rate,[positionKey,scaleKey,angleKey,opacityKey,sizeKey],pose,warn);
}

function readSequence(project, sequenceId) {
  const p = openProject(project);
  const id = sequenceId || (p.ids.length === 1 ? p.ids[0] : null);
  check(id, '请选择要导出的具体时间线');
  const seq = p.sequence(id), registry = p.assets();
  const {width,height} = seq.settings.canvas;
  const rate = ticks(seq.settings.timelineTimescale,'时间线时间基',1);
  const canvas = {width:ticks(width,'画布宽度',1),height:ticks(height,'画布高度',1),rate};
  const warnings = new Set();
  const fps = seq.settings.frameRate ? (record(seq.settings.frameRate) ? rational(seq.settings.frameRate) : seq.settings.frameRate) : 30;
  positive(fps,'项目帧率');
  if (seq.settings.backgroundColor && !/^#000000(ff)?$/i.test(seq.settings.backgroundColor))
    warnings.add('非黑色画布背景请在剪映重新指定');
  check(record(seq.items) && record(seq.tracks), '缺少轨道或片段');
  const order = [...seq.visualTrackOrder,...seq.audioTrackOrder];
  const tracks = new Map();
  const used = new Set();
  for (const [i,trackId] of order.entries()) {
    const track = own(seq.tracks,trackId);
    check(track && !tracks.has(trackId), '时间线轨道配置错误 ' + trackId);
    const label = track.name?.trim() || trackId;
    let unique = label;
    for (let n=2; used.has(unique); n++) unique = label + ' ' + n;
    used.add(unique);
    tracks.set(trackId,{...track,name:unique,z:i*100});
  }
  const active = [];
  let end = 0;
  for (const [itemId,item] of Object.entries(seq.items)) {
    const track = tracks.get(item.trackId);
    check(track && itemId === item.id, '时间线片段或轨道不匹配 ' + itemId);
    if (item.enabled === false || track.enabled === false || track.muted) {
      warnings.add('未导出已隐藏或静音的片段 ' + track.name + ' / ' + (item.label || itemId));
      continue;
    }
    const at = ticks(item.timelineStart,'时间线起点');
    end = Math.max(end,at+ticks(item.timelineDuration,'片段时长',1));
    active.push({item,track});
  }
  const custom = seq.outputRange?.mode === 'custom';
  const begin = custom ? ticks(seq.outputRange.start,'选区起点') : 0;
  if (custom) {
    end = begin + ticks(seq.outputRange.duration,'选区时长',1);
    warnings.add('按 OriginCut 自定义输出范围导出，范围外内容未加入剪映草稿');
  }
  check(end>begin,'时间线没有启用的内容');
  check(!Object.keys(seq.transitions || {}).length,'时间线包含尚不支持的原生转场，请替换为可单独编辑的过渡素材');
  const segments = [], graphics = [];
  const resolved = new Map();
  for (const {item,track} of active) {
    const lo = Math.max(0,begin-item.timelineStart);
    const hi = Math.min(item.timelineDuration,end-item.timelineStart);
    if (lo>=hi) continue;
    const tag = track.name + ' / ' + (item.label || item.id);
    const warn = msg => warnings.add(tag + '　' + msg);
    const segment = (a=lo,b=hi) => ({
      track:track.name,z:track.z,name:item.label || item.id,
      start:(item.timelineStart+a-begin)/rate,duration:(b-a)/rate
    });
    try {
      const effects = [...(item.sourceEffectStack || []),...(item.postEffectStack || []),...(track.effectStack || [])];
      check(!effects.some(e => own(seq.effects,e)?.enabled !== false), '请先将未支持的轨道或片段效果单独渲染后再导出');
      if (item.type === 'caption' || item.type === 'text') {
        const {data,placement} = textInfo(item,seq,warn);
        segments.push({...segment(),type:'text',...data,...visualInfo(item,null,placement,canvas,lo,hi,warn)});
      } else if (item.type === 'generator') {
        const g = item.generator;
        check(components.has(g?.componentId) && g.componentVersion === 1, '暂不支持这个组件或版本 ' + g?.componentId);
        check(record(g.props) && !Object.keys(g.resources || {}).length, '请使用配方自带的组件与参数');
        check(/^[a-zA-Z0-9_-]{1,128}$/.test(item.id), '无效的组件编号');
        const c = g.sourceClock;
        const timescale = c ? ticks(c.timescale,'组件时间基',1) : rate;
        const range = c ? ticks(c.rangeDurationTicks,'组件范围长度',1) : item.timelineDuration;
        const first = c ? ticks(c.rangeStartTicks,'组件起点') : 0;
        const total = c ? ticks(c.durationTicks,'组件时长',1) : item.timelineDuration;
        check(range+first <= total,'组件出点越界');
        const speed = range / timescale / (item.timelineDuration / rate);
        graphics.push({...segment(), id:item.id, component:g.componentId, props:g.props,
          sourceStart:first/timescale + lo/rate*speed, speed,
          sourceDuration:(hi-lo)/rate*speed,mediaDuration:total/timescale,
          ...visualInfo(item,{width:1080,height:1920},null,canvas,lo,hi,warn)});
      } else if (item.type === 'media' || item.type === 'image') {
        const asset = own(registry,item.assetId);
        if (!resolved.has(item.assetId)) resolved.set(item.assetId,resolveMedia(p.root,asset));
        const file = resolved.get(item.assetId);
        const name = !item.label || /^media \d+$/i.test(item.label) ? path.basename(file) : item.label;
        if (item.type === 'image') {
          const size = asset.mediaStructure?.imageSize;
          segments.push({...segment(),name,path:file,type:'photo',width:size?.width,height:size?.height,volume:0,
            ...visualInfo(item,size,null,canvas,lo,hi,warn)});
          continue;
        }
        const audio = track.kind === 'audio';
        const type = audio ? 'audio':'video';
        const sources = asset.mediaStructure?.streams?.filter(s => s.kind===type) || [];
        const stream = sources.find(s => s.streamIndex===item.streamIndex);
        check(stream, '媒体缺少对应的' + (audio?'音频':'视频') + '流');
        check(stream === sources[0], '多流文件请将选中的音轨或画面单独导入');
        if (audio) {
          check(item.audio && !item.audio.stem && !item.audioRepresentation, '请先将人声分离或派生的音频导出成单独文件');
          check(!item.audio.denoise && !item.audio.pan && !track.pan &&
            (!item.audio.channelMapping || item.audio.channelMapping.mode==='standard'), '请先将降噪、声道变换或声像处理保存为独立音频素材');
        }
        for (const slice of timeSlices(item,stream,rate,lo,hi)) {
          if (slice.silent) { warn('音频静音区间留空'); continue; }
          const {lo:a,hi:b,...timing} = slice;
          const common = {...segment(a,b),type,name,path:file,...timing};
          if (audio) {
            const mix = values => ({volume:(track.gain ?? 1)*(values['audio.gain'] ?? item.audio.gain ?? 1)});
            segments.push({...common,...animate(item,a,b,rate,['audio.gain'],mix,warn)});
            if (item.audio.timeStretchMode === 'resample' && Math.abs(timing.speed-1)>1e-6)
              warn('变速音调需在剪映复核');
          } else {
            const size = stream.displaySize;
            segments.push({...common,width:size?.width,height:size?.height,volume:0,...visualInfo(item,size,null,canvas,a,b,warn)});
          }
        }
      } else throw new Error('暂不支持片段类型 ' + item.type + '，请先单独渲染此片段');
    } catch (e) {
      throw new Error(tag + '　' + e.message);
    }
  }
  check(segments.length || graphics.length,'输出范围内没有可导出的片段');
  const duration = (end-begin)/rate;
  const sort = (a,b) => a.z-b.z || a.start-b.start;
  segments.sort(sort);
  graphics.sort(sort);
  if (!graphics.length && !segments.some(s=>s.type==='text') && segments.some(s=>s.type==='video' && s.duration>=duration*.96))
    warnings.add('时间线里有整片画面，未发现独立花字或配方组件。已合成的字幕、贴纸和镜头无法拆回内部图层。');
  if (segments.some(s => s.type==='audio' && s.duration>=duration*.96))
    warnings.add('整段音频按原时间线保留为单个片段，已经混入其中的人声、配乐或音效无法再次拆分。');
  if (segments.some(s=>s.type==='text')) warnings.add('字幕和标题为可编辑文字，字体和换行以剪映为准。');
  return {name:seq.name,width,height,fps,duration,segments,graphics,warnings:[...warnings]};
}
module.exports = {listSequences,readSequence};
