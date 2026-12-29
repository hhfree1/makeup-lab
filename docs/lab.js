"use strict";
const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const api = location.hostname === "hhfree1.github.io" ? "https://121.41.93.181" : "";
const fields = ["source", "reference"];
const photos = [null, null], urls = [null, null];
const samples = ["./demo-source.jpg", "./demo-reference.jpg"];
let result = null, busy = false, revision = 0, preset = false;
let controller, runtime = api ? "云端" : "本机";
const example = () => samples.length === 2 && photos.every((f,i) => f === samples[i]);
const type = () => example() ? "AI 合成示例" : photos.some(x => samples.includes(x)) ? "自选与合成混合" : "自选照片";
function message(text) { $("message").textContent = text; }
function lock(state) {
  busy = state;
  for (const el of all(".settings input,.settings button:not(#clear)")) el.disabled = state;
  $("generate").querySelector("span").textContent = state ? "正在处理…" : "生成试妆";
}
function setPhoto(i, file) {
  if (urls[i]) URL.revokeObjectURL(urls[i]);
  photos[i] = file;
  const img = $(i ? "refPic" : "srcPic");
  urls[i] = file instanceof File ? URL.createObjectURL(file) : null;
  img.hidden = !file;
  if (file) img.src = urls[i] || (i ? samples[1] : "./samples/before-35.jpg");
  else img.removeAttribute("src");
  $(fields[i]).value = "";
  $("sourceType").textContent = photos.every(Boolean) ? type() : "请选两张照片";
}
function empty(note) {
  result = null;
  $("stage").classList.add("single");
  $("cover").textContent = note;
  $("cover").hidden = false;
  for (const id of ["left","right"]) $(id).removeAttribute("src");
  $("save").removeAttribute("href");
  $("save").hidden = true;
  $("csv").disabled = true;
  $("origin").textContent = "等待生成";
  $("hint").textContent = "选好照片后点击生成试妆";
  $("meta").textContent = "暂无结果";
  $("score").textContent = "未评估";
  $("scoreText").textContent = "";
  $("dist").replaceChildren();
  $("angle").selectedIndex = $("natural").selectedIndex = 0;
}
function split() {
  const ratio = Number($("split").value) / 100;
  $("stage").style.setProperty("--cut", ratio*100 + "%");
  const margin = $("stage").clientWidth - $("left").clientWidth;
  $("stage").style.setProperty("--offset", margin*(.5-ratio) + "px");
}
$("split").oninput = split;
new ResizeObserver(split).observe($("stage"));
function view(name) {
  if (!result) return;
  const {images,metrics:m} = result;
  if (name === "old" && !images.old) name = "compare";
  const options = {
    compare:["before","after","原照","试妆后","左右拖动分界线，观察唇色和眼影"],
    old:["old","after","旧版","新版","相同照片和强度，左为原算法，右为改进版"],
    mask:[images.old_mask ? "old_mask" : null,"mask","旧版","新版","粉色为双唇，蓝色为眼部，金色为皮肤，白点是部分关键点"],
    sample:[null,"sample","","参考照","粉色取唇色，蓝色取上眼睑，金色取双颊底色"],
    heat:[null,"heat","","压缩前差异","暗色表示无变化，越亮变化越大。掩膜外变化 " + m.outside_pixels + " 像素"]
  };
  const [a,b,l,r,note] = options[name];
  $("stage").classList.toggle("single",!a);
  $("stage").classList.toggle("demo",name === "sample" ? photos[1] === samples[1] : photos[0] === samples[0]);
  $("cover").hidden = true;
  $("right").src = images[b];
  $("right").alt = r + " · " + note;
  if (a) $("left").src = images[a];
  $("lBadge").textContent = l;
  $("rBadge").textContent = r;
  $("hint").textContent = note;
  $("split").value = name === "mask" ? 32 : 48;
  for (const btn of all("#views button")) {
    btn.setAttribute("aria-pressed", btn.dataset.mode === name);
    btn.disabled = btn.dataset.mode === "old" && !images.old;
  }
  split();
}
all("#views button").forEach(b => b.onclick = () => view(b.dataset.mode));
const regions = ["唇部", "眼影", "面颊"];
function display(data, cached) {
  result = data;
  preset = cached;
  const {metrics:m,images} = data;
  const origin = (cached ? "预计算示例" : "实时生成") + " · " + Math.round(m.strength*100) + "%";
  $("origin").textContent = origin;
  $("meta").textContent = [origin,type(),m.landmarks + " 个关键点",m.changed_pixels.toLocaleString() + " 个像素变化",
      (cached ? "样例计算 " : "服务处理 ") + (m.elapsed_ms/1000).toFixed(2) + " 秒"].join("　/　");
  $("save").href = images.after;
  $("save").hidden = false;
  $("csv").disabled = false;
  $("natural").selectedIndex = 0;
  $("angle").selectedIndex = photos[0] === samples[0] ? 1 : 0;
  $("dist").replaceChildren();
  regions.forEach((region,i) => {
    const tr = $("dist").insertRow();
    for (const v of [region,m.before[i],m.old?.[i],m.after[i]]) {
      tr.insertCell().textContent = typeof v === "number" ? v.toFixed(2) : v ?? "—";
    }
  });
  $("score").textContent = m.cosine == null ? "未评估" : m.cosine.toFixed(4);
  $("scoreText").textContent = ({off:"本次未开启身份评估。",failed:"本次无法可靠对齐人脸。",unavailable:"此服务未加载评估模型。"})[m.identity] ||
    "五点对齐 → 512 维特征 → 余弦相似度";
  view("compare");
}
function strengthUI() {
  const val = Number($("strength").value);
  $("value").textContent = val + "%";
  $("strength").style.setProperty("--pos", ((val-10)/80*100) + "%");
  all("[data-level]").forEach(btn=>btn.setAttribute("aria-pressed",Number(btn.dataset.level) === val));
}
// Precomputed synthetic examples. No upload is needed to view or switch them.
const previews = {
  35 : {"images":{"before":"./samples/before-35.jpg","mask":"./samples/mask-35.jpg","sample":"./samples/sample-35.jpg","heat":"./samples/heat-35.jpg","old":"./samples/old-35.jpg","old_mask":"./samples/old_mask-35.jpg","after":"./samples/after-35.jpg"},"metrics":{"changed_pixels":5769,"outside_pixels":0,"strength":0.35,"before":[23.19,14.43,9.06],"after":[15.13,12.5,9.06],"old":[22.2,14.84,9.06],"cosine":0.9919,"identity":"insightface-mbf","landmarks":478,"elapsed_ms":910}},
  75 : {"images":{"before":"./samples/before-35.jpg","mask":"./samples/mask-35.jpg","sample":"./samples/sample-35.jpg","heat":"./samples/heat-75.jpg","old":"./samples/old-75.jpg","old_mask":"./samples/old_mask-35.jpg","after":"./samples/after-75.jpg"},"metrics":{"changed_pixels":6015,"outside_pixels":0,"strength":0.75,"before":[23.19,14.43,9.06],"after":[7.07,10.01,9.06],"old":[16.12,14.15,9.06],"cosine":0.98666,"identity":"insightface-mbf","landmarks":478,"elapsed_ms":914}},
  90 : {"images":{"before":"./samples/before-35.jpg","mask":"./samples/mask-35.jpg","sample":"./samples/sample-35.jpg","heat":"./samples/heat-90.jpg","old":"./samples/old-90.jpg","old_mask":"./samples/old_mask-35.jpg","after":"./samples/after-90.jpg"},"metrics":{"changed_pixels":6018,"outside_pixels":0,"strength":0.9,"before":[23.19,14.43,9.06],"after":[3,8.9,9.06],"old":[15.13,14.15,9.06],"cosine":0.98475,"identity":"insightface-mbf","landmarks":478,"elapsed_ms":915}}
};
function sample(level, token) {
  const data = JSON.parse(JSON.stringify(previews[level]));
  if (token !== revision) return;
  if (!$("evaluate").checked) Object.assign(data.metrics,{identity:"off",cosine:null});
  display(data,true);
}
$("strength").oninput = () => {
  ++revision;
  strengthUI();
  message("点击生成试妆，应用新的强度。当前图和数据仍对应上次结果。");
};
for (const btn of all("[data-level]")) btn.onclick = async () => {
  $("strength").value = btn.dataset.level;
  $("strength").oninput();
  if (example()) {
    const token = revision;
    try {
      sample(btn.dataset.level, token);
      if (token === revision) message("已显示预计算示例。点击生成试妆可调用实时接口。");
    } catch (e) { if (token === revision) message(e.message); }
  }
};
$("evaluate").onchange = () => {
  ++revision;
  if (!$("evaluate").checked && result) {
    result.metrics.cosine = null;
    result.metrics.identity = "off";
    $("score").textContent = "未评估";
    $("scoreText").textContent = "已关闭并清除本页分数。";
  }
  message("身份评估选项将在下一次生成时生效。");
};
function asFile(canvas, name) {
  return new Promise((resolve,reject) => canvas.toBlob(blob => {
    if (!blob) return reject(Error("无法转换图片，请换一张。"));
    resolve(new File([blob],name+".jpg",{type:"image/jpeg"}));
  }, "image/jpeg", .96));
}
async function restore() {
  const token=++revision;
  message("");
  empty("正在载入合成示例…");
  try {
    samples.forEach((f,i)=>setPhoto(i,f));
    $("evaluate").checked=true;
    $("strength").value=75;
    strengthUI();
    sample(75, token);
  } catch {
    if (token === revision) empty("示例暂时不可用，请选择两张照片生成。");
  }
}
$("resetBtn").onclick=restore;
$("clear").onclick=()=>{
  ++revision;
  controller?.abort();
  lock(false);
  setPhoto(0,null); setPhoto(1,null);
  $("evaluate").checked=false;
  empty("请选择本人照片和参考照片");
  message("已清空本页内容，已提交的处理任务可能仍在完成。");
};
fields.forEach((name,i)=>$(name).onchange=async event=>{
  const file=event.target.files[0];
  if (!file) return;
  event.target.value="";
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 8*1024*1024) {
    message("需要 8 MiB 以内的 JPEG、PNG 或 WebP 图片。");return;
  }
  const token=++revision;
  lock(true);
  let bitmap;
  try {
    bitmap=await createImageBitmap(file,{imageOrientation:"from-image"});
    if (token!==revision) return;
    if (Math.min(bitmap.width,bitmap.height)<128 || bitmap.width*bitmap.height>20000000)
      throw Error("请使用短边至少 128 像素、总像素不超过 2000 万的照片。");
    const c=document.createElement("canvas");
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    c.width=Math.round(bitmap.width*scale); c.height=Math.round(bitmap.height*scale);
    c.getContext("2d").drawImage(bitmap,0,0,c.width,c.height);
    const prepared=await asFile(c,name);
    if (token!==revision) return;
    setPhoto(i,prepared);
    $("evaluate").checked=false;
    empty("照片已更换，请点击生成试妆");
    message("图片已在浏览器内缩放并移除原始元数据，尚未上传。身份评估需自行勾选。");
  } catch (err) { if(token===revision) message(err instanceof DOMException ? "图片解码失败，请换一张。" : err.message); }
  finally { bitmap?.close(); if (token===revision) lock(false); }
});
function service(isReady, label) {
  $("service").textContent = label;
  $("service").classList.toggle("ready", isReady);
}
async function check() {
  try {
    const res=await fetch(api+"/api/health",{cache:"no-store",signal:AbortSignal.timeout(8500)});
    const state=await res.json();
    if(!res.ok || !state.version?.startsWith("2.1.")) throw Error();
    runtime = state.runtime==="ecs" ? "云端" : "本机";
    service(true,(state.runtime==="ecs" ? "云端" : "本机")+"服务在线");
    if (!state.identity) {
      $("evaluate").title="当前接口没有加载模型，实时生成时会显示未评估";
    }
  } catch {service(false,"服务暂未连接 · 可看示例");}
}
$("generate").onclick=async()=>{
  if (busy) return;
  if (!photos.every(Boolean)) return message("请先选好本人和参考照片。");
  const token=++revision;
  controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),55000);
  lock(true);message("正在定位两张脸并计算局部妆色…");
  try {
    const f=new FormData();
    photos.forEach((photo,i)=>{
      if (photo === samples[i]) f.set(fields[i]+"_demo","true");
      else f.set(fields[i],photo);
    });
    f.set("strength",String(Number($("strength").value)/100));
    f.set("evaluate",String($("evaluate").checked));
    const res=await fetch(api+"/api/analyze",{method:"POST",body:f,signal:controller.signal,credentials:"omit",redirect:"error"});
    if(!res.ok) {
      const data=await res.json().catch(()=>({}));
      throw Error(typeof data.detail==="string"?data.detail:res.status===429?"操作较频繁，请稍等再试。":"生成失败，请稍后重试。");
    }
    const data=await res.json();
    if(token!==revision) return;
    display(data,false);
    service(true,runtime+"服务在线");
    message(data.metrics.changed_pixels ? "" : "两张照片的局部色调相同或非常接近，试试更换参考图。");
    if(innerWidth<796) $("views").scrollIntoView({block:"start"});
  } catch(err) {
    if(token!==revision) return;
    const network = err.name==="AbortError" || err.name==="TypeError";
    if(network) service(false,"服务暂未连接 · 可看示例");
    message((network?"实时接口暂时不可用或请求超时，请稍后重试。":err.message)+(result?" 仍显示上一次结果。":""));
  } finally {clearTimeout(timer);if(token===revision)lock(false);}
};
$("csv").onclick=()=>{
  if(!result) return;
  const m=result.metrics;
  const rows=[["导出时间","数据来源","计算方式","本人角度","强度","部位","原照色度距离","旧版色度距离","新版色度距离","身份余弦","自然度观察","变色像素","区域外变化","处理毫秒"]];
  regions.forEach((part,i)=>rows.push([new Date().toISOString(),type(),preset?"预计算":"实时",$("angle").value,m.strength,part,m.before[i],m.old?.[i]??"未评估",m.after[i],m.cosine??"未评估",$("natural").value,m.changed_pixels,m.outside_pixels,m.elapsed_ms]));
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(row=>row.join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  link.download="试妆实验-"+Math.round(m.strength*100)+"-"+Date.now()+".csv";
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
};
const lesson=[
  ["保留本人五官结构、表情和明暗，让生成过程能延续原来的面部内容。","MediaPipe 分别定位两张脸的关键点。上妆位置由本人照片决定，所以两张脸不必位于同一像素坐标。"],
  ["提取参考照的妆容信息，尽可能减少参考人物身份、光线和背景的影响。","分别在双唇、左右上眼睑和两颊取样。去掉极亮和极暗的像素，估计 Lab 色度中位数，仍可能受环境光干扰。"],
  ["让对应区域交换风格信息，将口红对应到唇部，将眼影对应到眼睑。","按局部色度差、区域权重和滑块强度移动颜色。皮肤处理较轻，唇色更强，边缘向内逐渐减弱。"],
  ["将融合特征解码成结果图，训练时还要约束妆色、内容和真实感。","OpenCV 保留原有亮度通道和像素位置，转回彩色图再导出 JPEG。可单独用人脸模型比较原照和导出结果。"]
];
const steps=all("#steps button");
steps.forEach((button,i)=>button.onclick=()=>{
  steps.forEach(b=>b.setAttribute("aria-pressed",b===button));
  $("theory").textContent=lesson[i][0];$("practice").textContent=lesson[i][1];
});
steps[0].click();
restore();check();
