@if (@a)==(@b) @end /*
@echo off
setlocal DisableDelayedExpansion
"%SystemRoot%\System32\cscript.exe" //nologo //E:JScript "%~f0" %*
set "result=%errorlevel%"
if "%~1"=="" pause
exit /b %result%
*/
// Windows Script Host, offline. Usage: import.cmd [-DestinationRoot "D:\..."]
// Plain UTF-8 source, no BOM. Never edit the input files or the Jianying index.
var fs = new ActiveXObject("Scripting.FileSystemObject");
var shell = new ActiveXObject("WScript.Shell");
var src = fs.GetParentFolderName(WScript.ScriptFullName);
var stage = "", destination = "", page, codec, messages;

function readText(path) {
    var s = new ActiveXObject("ADODB.Stream");
    s.Type = 2; s.Charset = "utf-8"; s.Open();
    s.LoadFromFile(path);
    var text = s.ReadText(-1); s.Close();
    return text.replace(/^\uFEFF/, "");
}
function writeText(path, data) {
    var s = new ActiveXObject("ADODB.Stream"), t = new ActiveXObject("ADODB.Stream");
    s.Type = 2; s.Charset = "utf-8"; s.Open();
    s.WriteText(data); s.Position = 0; s.Type = 1; s.Position = 3;
    t.Type = 1; t.Open(); s.CopyTo(t); t.SaveToFile(path, 1);
    t.Close(); s.Close();
    if (readText(path) !== data) throw Error(messages.writeError + path);
}
function join(path, name) { return fs.BuildPath(path, name); }
function forward(path) { return path.replace(/\\/g, "/"); }
function occupied(path) { return fs.FolderExists(path) || fs.FileExists(path); }
function uid() {
    try {
        var s = new ActiveXObject("Scriptlet.TypeLib").GUID.substring(1, 37);
        if (/^[A-F0-9-]{36}$/i.test(s)) return s.toUpperCase();
    } catch (e) {}
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function(c) {
        var n = Math.floor(Math.random() * 16);
        return (c == "x" ? n : (n & 3) | 8).toString(16).toUpperCase();
    });
}
function draftRoot() {
    var local = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%");
    var home = join(local, "JianyingPro\\User Data");
    var ini = join(home, "Config\\globalSetting");
    if (!fs.FolderExists(home)) throw Error(messages.noApp);
    if (fs.FileExists(ini)) {
        var hit = /^currentCustomDraftPath[ \t]*=[ \t]*([^\r\n]*)/im.exec(readText(ini));
        if (hit && hit[1]) {
            var raw = hit[1].replace(/^"(.*)"$/, "$1");
            // Qt stores literal backslashes as \\ and some Unicode as \xNNNN.
            if (raw.indexOf("\\\\") >= 0 || raw.indexOf(":/") == 1) {
                raw = raw.replace(/\\\\|\\x([a-f0-9]{1,4})/ig, function(a, n) {
                    return n ? String.fromCharCode(parseInt(n, 16)) : "\\";
                });
            }
            if (raw) return raw;
        }
    }
    return join(home, "Projects\\com.lveditor.draft");
}
function checkedRoot() {
    var args = WScript.Arguments, root;
    if (args.length == 2 && args.Item(0).toLowerCase() == "-destinationroot") {
        root = args.Item(1);
    } else if (!args.length) {
        root = draftRoot();
        var wmi = GetObject("winmgmts:root\\cimv2");
        if (wmi.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name='JianyingPro.exe'").Count > 0) {
            throw Error(messages.closeApp);
        }
    } else throw Error(messages.usage);
    if (!/^[a-z]:[\\\/]/i.test(root) || !fs.FolderExists(root)) throw Error(messages.noRoot + root);
    root = fs.GetAbsolutePathName(root);
    var drive = fs.GetDrive(fs.GetDriveName(root)).DriveType;
    if (drive != 2 && drive != 1) throw Error(messages.needLocal + root);
    if ((root.toLowerCase() + "\\").indexOf(src.toLowerCase() + "\\") == 0) throw Error(messages.inside);
    return root;
}
function noLink(entry) {
    if (entry.Attributes & 1024) throw Error(messages.noLink + entry.Path);
}
function copyOne(path, target) {
    var item = fs.GetFile(path); noLink(item);
    fs.CopyFile(path, target, false);
    if (item.Size != fs.GetFile(target).Size) throw Error(messages.writeError + target);
}
function copyMedia(from, to) {
    var dir = fs.GetFolder(from); noLink(dir);
    fs.CreateFolder(to);
    var e, item;
    for (e = new Enumerator(dir.Files); !e.atEnd(); e.moveNext()) {
        item = e.item(); copyOne(item.Path, join(to, item.Name));
    }
    for (e = new Enumerator(dir.SubFolders); !e.atEnd(); e.moveNext()) {
        item = e.item(); copyMedia(item.Path, join(to, item.Name));
    }
}
function newPath(old) {
    var path = forward(String(old));
    var idx = path.toLowerCase().lastIndexOf("/media/");
    var tail = idx >= 0 ? path.substr(idx + 7) : path.replace(/^media\//i, "");
    if (!tail || /(^|\/)(\.{1,2}|)(\/|$)|[:*?"<>|]/.test(tail)) throw Error(messages.badPath + path);
    var local = "Media\\" + tail.replace(/\//g, "\\");
    if (!fs.FileExists(join(src, local))) throw Error(messages.missing + local);
    return forward(join(destination, local));
}
function migrate() {
    var root = checkedRoot(), i, k;
    var required = ["draft_content.json", "draft_info.json", "draft_meta_info.json", "draft_cover.jpg", messages.csv];
    for (i = 0; i < required.length; ++i) {
        if (!fs.FileExists(join(src, required[i]))) throw Error(messages.missing + required[i]);
    }
    var raw = readText(join(src, required[0]));
    if (raw !== readText(join(src, required[1]))) throw Error(messages.changed);
    var data = codec.parse(raw), meta = codec.parse(readText(join(src, required[2])));
    if (!meta.draft_id || data.id !== meta.draft_id || !data.tracks.length) throw Error(messages.changed);
    var title = meta.draft_name;
    if (!title || /[\\\/:*?"<>|\x00-\x1f]|[. ]$/.test(title)) throw Error(messages.changed);
    var label = title, num = 2;
    while (occupied(join(root, label))) label = title + messages.suffix + num++;
    destination = join(root, label);
    var id = uid(), now = new Date().getTime() * 1000;
    data.id = meta.draft_id = id;
    data.name = meta.draft_name = label;
    meta.draft_fold_path = forward(destination);
    meta.draft_root_path = forward(root);
    meta.draft_cover = "draft_cover.jpg";
    meta.tm_draft_create = meta.tm_draft_modified = now;
    var groups = [data.materials.videos, data.materials.audios], count = 0, linked = 0;
    for (k = 0; k < groups.length; ++k) {
        var rows = groups[k];
        for (i = 0; i < rows.length; ++i) {
            rows[i].path = newPath(rows[i].path); ++count;
        }
    }
    for (k = 0; k < meta.draft_materials.length; ++k) {
        var list = meta.draft_materials[k].value;
        for (i = 0; i < list.length; ++i) {
            if (list[i].file_Path) { list[i].file_Path = newPath(list[i].file_Path); ++linked; }
        }
    }
    if (count != linked) throw Error(messages.changed);
    var json = codec.stringify(data), info = codec.stringify(meta);
    if (codec.parse(json).id !== id || codec.parse(info).draft_id !== id) throw Error(messages.changed);
    WScript.Echo(messages.copy + count);
    var temp = join(root, ".SERUNA-" + id + ".partial");
    fs.CreateFolder(temp);
    stage = temp;
    copyMedia(join(src, "Media"), join(stage, "Media"));
    for (i = 3; i < required.length; ++i) copyOne(join(src, required[i]), join(stage, required[i]));
    writeText(join(stage, required[2]), info);
    writeText(join(stage, required[1]), json);
    writeText(join(stage, required[0]), json);
    if (occupied(destination)) throw Error(messages.conflict);
    // Single local rename. The existing folder, if any, is never merged or overwritten.
    fs.GetFolder(stage).Name = label;
    stage = "";
    WScript.Echo(messages.success + label);
    WScript.Echo(destination);
    WScript.Echo(messages.next);
}
try {
    // Use the Windows JSON decoder on local data only, never evaluate file contents.
    page = new ActiveXObject("htmlfile");
    page.write('<meta http-equiv="x-ua-compatible" content="IE=9"/>');
    codec = page.parentWindow.JSON;
    var dict = readText(WScript.ScriptFullName).split("/*ZH" + "*/")[1].split("*/")[0].replace(/^\s*\/\*/, "");
    messages = codec.parse(dict);
    migrate();
} catch (err) {
    WScript.Echo((messages ? messages.error : "Import failed. ") + err.message);
    if (stage) WScript.Echo(messages.partial + stage);
    WScript.Quit(1);
}
/*ZH*/
/*{
    "csv":"逐项定位.csv",
    "error":"导入未完成。 ",
    "usage":"请双击本文件导入，或使用 -DestinationRoot 指定已有的本地目录。",
    "noApp":"请先启动一次剪映专业版，在全局设置中确认草稿位置，然后退出剪映。",
    "closeApp":"请先保存正在编辑的项目并完全退出剪映专业版，然后重新双击本文件。",
    "noRoot":"请在剪映全局设置中确认草稿位置，当前目录不存在或无法识别 — ",
    "needLocal":"请在剪映中设置本地磁盘作为草稿位置 — ",
    "inside":"请将压缩包解压到草稿目录之外，再从解压后的文件夹导入。",
    "changed":"工程内容不一致，请重新解压原始分层工程包。",
    "badPath":"工程中的素材路径无效 — ",
    "missing":"缺少文件，请先完整解压工程包 — ",
    "noLink":"素材中不能包含目录链接 — ",
    "conflict":"目标位置刚出现了同名项目，已停止导入。",
    "writeError":"文件复制校验失败 — ",
    "suffix":" 副本 ",
    "copy":"正在复制分层工程，素材数为 ",
    "success":"已导入剪映本地草稿 — ",
    "next":"打开剪映专业版，在首页的本地草稿中找到上面的名称。",
    "partial":"未完成的临时文件夹位于 "
}*/