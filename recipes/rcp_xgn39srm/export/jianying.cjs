'use strict';
/**
 * Windows 剪映草稿写入器。只用 Node 内置模块。调用前在 outDir/Media 准备媒体。
 * writeDraft(outDir, {name, width, height, fps, duration?, relativePaths?, segments})
 * 每段 {type:'video'|'photo'|'audio'|'text', track, z, name?, start, duration, ...}
 * 时间均为秒，源入点 sourceStart，源时长 sourceDuration，完整媒体 mediaDuration。
 * x/y 是画布内中心像素，左上角为原点。scale 是相对适配画布的倍率，设置
 * displayWidth 时按期望像素宽度计算基准倍率。keyframes 时间相对本段起点。
 * relativePaths 只用于迁移包，导入到剪映时应换回绝对路径。
 */
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

const uid = () => randomUUID().replace(/-/g, '');
const slash = p => p.replace(/\\/g, '/');
const buckets = names => Object.fromEntries(names.trim().split(/\s+/).map(k => [k, []]));
const defaults = {video: '主画面', photo: '贴纸', text: '文字', audio: '声音'};
const filenames = ['draft_meta_info.json', 'draft_info.json', 'draft_content.json'];
function check(ok, message) {
  if (!ok) throw Error(message);
}
function numeric(value, what, min = -Infinity, max = Infinity) {
  check(Number.isFinite(value) && value >= min && value <= max, what + ' 无效');
  return value;
}
function positive(n, what) {
  return numeric(n, what, Number.MIN_VALUE);
}
function dimension(n, what) {
  check(Number.isSafeInteger(n) && n > 0, what + ' 必须为正整数');
  return n;
}
function us(v, what) {
  const n = Math.round(numeric(v, what, 0) * 1e6);
  check(Number.isSafeInteger(n), what + ' 超过微秒精度可表示范围');
  return n;
}
function range(start, duration, label) {
  const a = us(start, label + '起点');
  const b = us(start + positive(duration, label + '时长'), label + '终点');
  return {start: a, duration: positive(b - a, label + '时长')};
}
function string(value, what) {
  check(typeof value === 'string' && value.trim() && !value.includes('\x00'), what + ' 为空或无效');
  return value;
}
function color(value) {
  check(typeof value === 'string' && /^#?[a-f0-9]{6}$/i.test(value), '请使用 #RRGGBB 格式的颜色');
  return value.match(/[a-f0-9]{2}/ig).map(pair => parseInt(pair, 16) / 255);
}

function project(name, width, height, fps) {
  const platform = {app_id: 3704, app_source: 'lv', app_version: '5.9.0', os: 'windows'};
  return {
    id: randomUUID().toUpperCase(), name, canvas_config: {width, height, ratio: 'original'},
    fps, duration: 0, source: 'default', version: 360000, new_version: '110.0.0',
    create_time: 0, update_time: 0, platform, last_modified_platform: {...platform},
    color_space: 0, cover: null, extra_info: null, free_render_index_mode_on: false,
    group_container: null, mutable_config: null, relationships: [], render_index_track_mode_on: false,
    retouch_cover: null, static_cover_image_path: '', time_marks: null, tracks: [],
    config: {
      adjust_max_index: 1, attachment_info: [], combination_max_index: 1, export_range: null,
      extract_audio_last_index: 1, lyrics_recognition_id: '', lyrics_sync: true, lyrics_taskinfo: [],
      maintrack_adsorb: false, material_save_mode: 0, multi_language_current: 'none',
      multi_language_list: [], multi_language_main: 'none', multi_language_mode: 'none',
      original_sound_last_index: 1, record_audio_last_index: 1, sticker_max_index: 1,
      subtitle_keywords_config: null, subtitle_recognition_id: '', subtitle_sync: true,
      subtitle_taskinfo: [], system_font_list: [], video_mute: false, zoom_info_params: null,
    },
    keyframe_graph_list: [],
    keyframes: buckets('adjusts audios effects filters handwrites stickers texts videos'),
    materials: buckets(
      'ai_translates audio_balances audio_effects audio_fades audio_track_indexes audios beats ' +
      'canvases chromas common_mask color_curves digital_humans drafts effects flowers green_screens ' +
      'handwrites hsl images log_color_wheels loudnesses manual_deformations masks material_animations ' +
      'material_colors multi_language_refs placeholders plugin_effects primary_color_wheels realtime_denoises ' +
      'shapes smart_crops smart_relights sound_channel_mappings speeds stickers tail_leaders text_templates ' +
      'texts time_marks transitions video_effects video_trackings videos vocal_beautifys vocal_separations')
  };
}

function metadata(draft, folder, portable) {
  const now = Date.now() * 1000;
  const groups = [0, 1, 2, 3, 6, 7, 8].map(type => ({type, value: []}));
  for (const m of [...draft.materials.videos, ...draft.materials.audios]) {
    groups[0].value.push({
      id: m.id, extra_info: path.basename(m.path), file_Path: m.path,
      metetype: m.type === 'extract_music' ? 'music' : m.type, duration: m.duration,
      width: m.width ?? 0, height: m.height ?? 0, create_time: -1, import_time: -1, import_time_ms: -1,
      item_source: 1, type: 0, md5: '', material_color_tag: '',
      roughcut_time_range: {start: -1, duration: -1}, sub_time_range: {start: -1, duration: -1},
    });
  }
  return {
    draft_id: draft.id, draft_name: draft.name, draft_materials: groups,
    draft_cover: 'draft_cover.jpg', draft_fold_path: portable ? '.' : slash(folder),
    draft_root_path: portable ? '..' : slash(path.dirname(folder)), tm_duration: draft.duration,
    tm_draft_create: now, tm_draft_modified: now, tm_draft_removed: 0,
    cloud_package_completed_time: '', draft_cloud_capcut_purchase_info: '',
    draft_cloud_last_action_download: false, draft_cloud_materials: [], draft_cloud_purchase_info: '',
    draft_cloud_template_id: '', draft_cloud_tutorial_info: '', draft_cloud_videocut_purchase_info: '',
    draft_deeplink_url: '', draft_enterprise_info: {
      draft_enterprise_extra: '', draft_enterprise_id: '', draft_enterprise_name: '', enterprise_material: [],
    },
    draft_is_ai_packaging_used: false, draft_is_ai_shorts: false, draft_is_ai_translate: false,
    draft_is_article_video_draft: false, draft_is_from_deeplink: 'false', draft_is_invisible: false,
    draft_materials_copied_info: [], draft_new_version: '', draft_removable_storage_device: '',
    draft_segment_extra_info: [], draft_type: '', tm_draft_cloud_completed: '', tm_draft_cloud_modified: 0,
  };
}

function textMaterial(s, canvas) {
  const text = string(s.text, '文字');
  const font = positive(s.fontSize ?? 60, '字号');
  const size = Math.max(0.001, +(font * 1080 / Math.min(canvas.width, canvas.height) / 8).toFixed(3));
  const outline = numeric(s.strokeWidth ?? (s.strokeColor ? font * 0.08 : 0), '描边宽度', 0);
  const hex = s.color ?? '#FFFFFF';
  const body = {
    fill: {alpha: 1, content: {render_type: 'solid', solid: {alpha: 1, color: color(hex)}}},
    size, bold: !!(s.bold ?? true), italic: !!s.italic, underline: !!s.underline,
    strokes: outline ? [{
      content: {solid: {alpha: 1, color: color(s.strokeColor ?? '#000000')}}, width: outline / font,
    }] : [],
  };
  if (s.shadowColor) {
    body.shadows = [{
      diffuse: 1 / 600, alpha: numeric(s.shadowOpacity ?? 0.92, '阴影透明度', 0, 1),
      distance: numeric(s.shadowDistance ?? 7, '阴影距离', 0),
      content: {solid: {color: color(s.shadowColor)}}, angle: numeric(s.shadowAngle ?? -80, '阴影角度'),
    }];
  }
  const styles = [];
  const length = Array.from(text).length;
  const mark = s.highlight ? string(s.highlight, '高亮词') : '';
  const index = mark ? text.indexOf(mark) : -1;
  if (index >= 0) {
    const a = Array.from(text.slice(0, index)).length;
    const b = a + Array.from(mark).length;
    if (a) styles.push({...body, range: [0, a]});
    styles.push({...body, range: [a, b], size: +(size * 1.11).toFixed(3),
      fill: {alpha: 1, content: {render_type: 'solid', solid: {alpha: 1, color: color(s.highlightColor ?? '#FFE000')}}}});
    if (b < length) styles.push({...body, range: [b, length]});
  } else styles.push({...body, range: [0, length]});
  return {
    id: uid(), type: 'text', content: JSON.stringify({styles, text}), typesetting: 0,
    alignment: s.align === 'left' ? 0 : s.align === 'right' ? 2 : 1,
    letter_spacing: 0, line_spacing: 0.02, line_feed: 1, line_max_width: 1, force_apply_line_max_width: false,
    check_flag: 7 | (outline ? 8 : 0) | (s.shadowColor ? 32 : 0), global_alpha: 1,
    font_size: size, text_color: '#' + hex.replace('#', '').toUpperCase(), text_alpha: 1,
  };
}

function sourceTiming(s, target) {
  const sourceStart = s.sourceStart ?? 0;
  const rate = positive(s.speed ?? 1, '速度');
  const src = range(sourceStart, s.sourceDuration ?? s.duration * rate, '源片段');
  if (s.speed != null && s.sourceDuration != null) {
    check(Math.abs(src.duration - target.duration * rate) <= 2 + rate + target.duration * 1e-5,
      '源片段时长、速度和时间线长度不一致');
  }
  const end = src.start + src.duration;
  const total = s.type === 'photo' ? Math.max(10800e6, end)
    : s.mediaDuration == null ? 0 : positive(us(s.mediaDuration, '原文件时长'), '原文件时长');
  check(!total || end <= total + 2, '源片段超出原文件时长');
  const speed = s.sourceDuration != null ? src.duration / target.duration : rate;
  return {src, speed, end, total};
}

function mediaFor(ctx, s, time) {
  const absolute = path.resolve(ctx.folder, string(s.path, '媒体路径'));
  const relative = slash(path.relative(ctx.folder, absolute));
  check(!ctx.portable || /^Media\/.+/i.test(relative), '分享包素材必须位于草稿的 Media 文件夹内');
  const key = s.type + ':' + (process.platform === 'win32' ? absolute.toLowerCase() : absolute);
  const isAudio = s.type === 'audio';
  const width = isAudio ? 0 : dimension(s.width, '素材宽度');
  const height = isAudio ? 0 : dimension(s.height, '素材高度');
  let item = ctx.files.get(key);
  if (!item) {
    const stat = fs.statSync(absolute, {throwIfNoEntry: false});
    check(stat && stat.isFile() && stat.size > 0, '素材缺失或为空 ' + relative);
    if (ctx.portable) {
      const realRelative = slash(path.relative(fs.realpathSync(ctx.folder), fs.realpathSync(absolute)));
      check(/^Media\/.+/i.test(realRelative), '媒体链接指向分享包之外');
    }
    const id = uid();
    const name = string(s.mediaName ?? s.name ?? path.parse(absolute).name, '素材名称');
    const base = {id, local_material_id: id, duration: 0, category_id: '', category_name: 'local',
      path: ctx.portable ? relative : slash(absolute)};
    const mat = isAudio ? {
      ...base, app_id: 0, check_flag: 3, copyright_limit_type: 'none', effect_id: '', formula_id: '',
      music_id: id, name, source_platform: 0, type: 'extract_music', wave_points: [],
    } : {
      ...base, audio_fade: null, check_flag: 63487, crop: {
        upper_left_x: 0, upper_left_y: 0, upper_right_x: 1, upper_right_y: 0,
        lower_left_x: 0, lower_left_y: 1, lower_right_x: 1, lower_right_y: 1,
      }, crop_ratio: 'free', crop_scale: 1, height, material_id: id, material_name: name,
      media_path: '', type: s.type, width,
    };
    ctx.draft.materials[isAudio ? 'audios' : 'videos'].push(mat);
    item = {mat, total: 0, end: 0};
    ctx.files.set(key, item);
  }
  check(isAudio || (item.mat.width === width && item.mat.height === height), '同一素材尺寸矛盾');
  if (time.total) {
    check(!item.total || s.type === 'photo' || Math.abs(time.total - item.total) <= 2, '同一素材时长矛盾');
    item.total = Math.max(item.total, time.total);
  }
  item.end = Math.max(item.end, time.end);
  check(!item.total || item.end <= item.total + 2, '重复使用的片段超出素材时长');
  item.mat.duration = Math.max(item.end, item.total);
  return item.mat;
}

function geometry(s, canvas) {
  const w = canvas.width, h = canvas.height;
  const fit = s.displayWidth == null ? 1 :
    positive(s.displayWidth, '显示宽度') / Math.min(w, h * s.width / s.height);
  positive(fit, '宽度适配倍率');
  const conversions = {
    x: ['KFTypePositionX', x => (numeric(x, '中心 X') - w / 2) / (w / 2)],
    y: ['KFTypePositionY', y => (h / 2 - numeric(y, '中心 Y')) / (h / 2)],
    rotation: ['KFTypeRotation', v => numeric(v, '旋转角度')],
    opacity: ['KFTypeAlpha', v => numeric(v, '不透明度', 0, 1)],
    scale: ['KFTypeScaleX', v => positive(positive(v, '缩放') * fit, '缩放结果')],
    volume: ['KFTypeVolume', v => numeric(v, '音量', 0)],
  };
  const scale = conversions.scale[1](s.scale ?? 1);
  const clip = s.type === 'audio' ? null : {
    alpha: conversions.opacity[1](s.opacity ?? 1), flip: {horizontal: !!s.flipX, vertical: !!s.flipY},
    rotation: conversions.rotation[1](s.rotation ?? 0), scale: {x: scale, y: scale},
    transform: {x: conversions.x[1](s.x ?? w / 2), y: conversions.y[1](s.y ?? h / 2)},
  };
  return {clip, conversions};
}

function keyframes(s, duration, conversions) {
  if (s.keyframes == null) return [];
  check(Array.isArray(s.keyframes), '关键帧必须为数组');
  const series = new Map();
  for (const frame of s.keyframes) {
    const t = us(frame.time, '关键帧时间');
    check(t <= duration + 1, '关键帧超出片段时长');
    for (const key of Object.keys(frame)) {
      if (key === 'time') continue;
      check(Object.hasOwn(conversions, key), '不支持的关键帧属性 ' + key);
      check(s.type !== 'audio' || key === 'volume', '音频只支持音量关键帧');
      check(key !== 'volume' || ['video','audio'].includes(s.type), '此片段不支持音量关键帧');
      const [kind, convert] = conversions[key];
      if (!series.has(kind)) series.set(kind, new Map());
      const list = series.get(kind);
      const offset = Math.min(t, duration);
      check(!list.has(offset), '同一属性出现重复时间的关键帧');
      list.set(offset, {
        id: uid(), time_offset: offset, values: [numeric(convert(frame[key]), key)],
        curveType: 'Line', graphID: '', left_control: {x: 0, y: 0}, right_control: {x: 0, y: 0},
      });
    }
  }
  return Array.from(series, ([kind, list]) => ({
    id: uid(), material_id: '', property_type: kind,
    keyframe_list: [...list.values()].sort((a, b) => a.time_offset - b.time_offset),
  }));
}

function segment(ctx, s) {
  const target = range(s.start, s.duration, '时间线');
  const {materials, canvas_config} = ctx.draft;
  const refs = [];
  let mat, source = null, speed = 1;
  if (s.type === 'text') {
    mat = textMaterial(s, canvas_config);
    materials.texts.push(mat);
  } else {
    const time = sourceTiming(s, target);
    source = time.src;
    speed = time.speed;
    mat = mediaFor(ctx, s, time);
    const id = uid();
    refs.push(id);
    materials.speeds.push({curve_speed: null, id, mode: 0, speed, type: 'speed'});
  }
  const fadeIn = us(s.fadeIn ?? 0, '淡入时长'), fadeOut = us(s.fadeOut ?? 0, '淡出时长');
  if (fadeIn || fadeOut) {
    check(s.type === 'audio' || s.type === 'video', '只有声音和视频支持音量淡入淡出');
    check(fadeIn + fadeOut <= target.duration + 1, '淡入淡出超过片段长度');
    const id = uid();
    refs.push(id);
    materials.audio_fades.push({id, fade_in_duration: fadeIn, fade_out_duration: fadeOut,
      fade_type: 0, type: 'audio_fade'});
  }
  const {clip, conversions} = geometry(s, canvas_config);
  const volume = conversions.volume[1](s.volume ?? 1);
  const item = {
    id: uid(), material_id: mat.id, desc: string(s.name ?? s.text ?? mat.name ?? mat.material_name, '片段名称'),
    enable_adjust: true, enable_color_correct_adjust: false, enable_color_curves: true,
    enable_color_match_adjust: false, enable_color_wheels: true, enable_lut: true,
    enable_smart_color_adjust: false, last_nonzero_volume: volume || 1, reverse: false,
    track_attribute: 0, track_render_index: 0, visible: true, target_timerange: target,
    common_keyframes: keyframes(s, target.duration, conversions), keyframe_refs: [],
    source_timerange: source, speed, volume: s.muted ? 0 : volume,
    extra_material_refs: refs, is_tone_modify: false, clip,
  };
  if (clip) item.uniform_scale = {on: true, value: 1};
  if (s.type !== 'text') item.hdr_settings = clip ? {intensity: 1, mode: 1, nits: 1000} : null;
  return item;
}

// 先按逻辑轨道及图层排序，再给重叠片段分配子轨，避免剪映吞掉同轨上的声音或贴纸。
function arrange(draft, groups) {
  const names = new Set();
  for (const g of [...groups.values()].sort((a,b) => a.z - b.z)) {
    const lanes = [];
    g.items.sort((a,b) => a.target_timerange.start - b.target_timerange.start);
    for (const item of g.items) {
      const {start, duration} = item.target_timerange;
      let lane = lanes.find(l => l.end <= start);
      if (!lane) {
        let name = g.name, n = 2;
        while (names.has(name)) name = g.name + ' · ' + n++;
        names.add(name);
        const track = {id: uid(), type: g.type, name, attribute: 0, flag: 0, is_default_name: false, segments: []};
        lane = {index: draft.tracks.length, track, end: 0};
        draft.tracks.push(track);
        lanes.push(lane);
      }
      lane.end = start + duration;
      item.render_index = lane.index;
      lane.track.segments.push(item);
      draft.duration = Math.max(draft.duration, lane.end);
    }
  }
}

function buildDraft(outDir, spec) {
  const folder = path.resolve(string(outDir, '草稿目录'));
  const name = string(spec.name ?? path.basename(folder), '草稿名称');
  check(!/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(name) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name),
    '草稿名称不能用作本地文件夹名');
  const draft = project(name, dimension(spec.width, '画布宽度'), dimension(spec.height, '画布高度'), positive(spec.fps, '帧率'));
  const ctx = {folder, draft, portable: !!spec.relativePaths, files: new Map()};
  const groups = new Map();
  check(Array.isArray(spec.segments) && spec.segments.length > 0, '时间线没有可编辑项');
  spec.segments.forEach((s, i) => {
    try {
      check(s && Object.hasOwn(defaults, s.type), '不支持的片段类型');
      const type = s.type === 'photo' ? 'video' : s.type;
      const label = string(s.track ?? defaults[s.type], '轨道名称');
      const z = numeric(s.z ?? (s.type === 'video' ? 0 : s.type === 'photo' ? 10 : s.type === 'text' ? 20 : 30), '图层顺序');
      const key = JSON.stringify([type, label, z]);
      if (!groups.has(key)) groups.set(key, {name: label, type, z, items: []});
      groups.get(key).items.push(segment(ctx, s));
    } catch (e) {
      throw Error('第 ' + (i + 1) + ' 项 ' + (s?.name ?? s?.track ?? '') + ' ｜ ' + e.message);
    }
  });
  arrange(draft, groups);
  if (spec.duration != null) {
    const duration = positive(us(spec.duration, '总时长'), '总时长');
    check(draft.duration <= duration + 1, '片段超出时间线总时长');
    draft.duration = Math.max(draft.duration, duration);
  }
  return {draft, meta: metadata(draft, folder, ctx.portable)};
}

function writeDraft(outDir, spec) {
  const folder = path.resolve(string(outDir, '草稿目录'));
  for (const name of [...filenames, 'Timelines', '.locked']) {
    check(!fs.existsSync(path.join(folder, name)), '此处已有剪映草稿，请换一个新文件夹');
  }
  const {draft, meta} = buildDraft(folder, spec);
  const content = JSON.stringify(draft);
  fs.mkdirSync(folder, {recursive: true});
  // 只新建，最后才写供剪映扫描的 draft_content.json。
  for (const name of filenames) {
    fs.writeFileSync(path.join(folder, name), name === filenames[0] ? JSON.stringify(meta) : content, {flag: 'wx'});
  }
  return {draft, meta};
}

module.exports = {buildDraft, writeDraft};
