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
  $("scale").hidden = true;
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
  const options = {
    compare:["before","after","原照","试妆后","左右拖动分界线，观察唇色和眼影"],
    mask:[null,"mask","","上妆区域","粉色是双唇，蓝色是眼睑，金色是皮肤，白点标出部分关键点"],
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
  $("split").value = 48;
  for (const btn of all("#views button")) {
    btn.setAttribute("aria-pressed", btn.dataset.mode === name);

  }
  split();
}
all("#views button").forEach(b => b.onclick = () => view(b.dataset.mode));
all("[data-jump]").forEach(button => button.onclick = () => {
  if (!result) { message("先生成试妆，即可查看对应区域。"); $("generate").focus(); return; }
  view(button.dataset.jump);
  $("views").scrollIntoView({block:"start"});
});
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
  const max = Math.max(1,...m.before,...m.after);
  regions.forEach((region,i) => {
    const row = document.createElement("div");
    row.className = "pair";
    const name = document.createElement("span");
    name.textContent = region;
    row.append(name);
    for(const [k,label] of [["before","原照"],["after","试妆后"]]){
      const v = m[k][i];
      const bar = document.createElement("div");
      bar.className = "bar-"+k;
      bar.style.setProperty("--distance", (100*v/max)+"%");
      bar.setAttribute("aria-label",region+" · "+label+" "+v.toFixed(2));
      const value=document.createElement("b");
      value.textContent=v.toFixed(2);
      row.append(bar,value);
    }
    $("dist").append(row);
  });
  $("scale").hidden = m.cosine == null;
  if (m.cosine != null) $("scale").style.setProperty("--score", ((m.cosine+1)*50)+"%");
  $("score").textContent = m.cosine == null ? "未评估" : m.cosine.toFixed(4);
  $("scoreText").textContent = ({off:"本次未开启身份评估。",failed:"本次无法可靠对齐人脸。",unavailable:"此服务未加载评估模型。"})[m.identity] ||
    "两组 512 维特征的余弦值";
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
  "35": {
    "images": {
      "before": "./samples/before-35.jpg",
      "mask": "./samples/mask-35.jpg",
      "sample": "./samples/sample-35.jpg",
      "heat": "./samples/heat-35.jpg",
      "after": "./samples/after-35.jpg"
    },
    "metrics": {
      "changed_pixels": 5769,
      "outside_pixels": 0,
      "strength": 0.35,
      "before": [
        23.19,
        14.43,
        9.06
      ],
      "after": [
        15.13,
        12.5,
        9.06
      ],
      "cosine": 0.9919,
      "identity": "insightface-mbf",
      "landmarks": 478,
      "elapsed_ms": 698
    }
  },
  "75": {
    "images": {
      "before": "./samples/before-35.jpg",
      "mask": "./samples/mask-35.jpg",
      "sample": "./samples/sample-35.jpg",
      "heat": "./samples/heat-75.jpg",
      "after": "./samples/after-75.jpg"
    },
    "metrics": {
      "changed_pixels": 6015,
      "outside_pixels": 0,
      "strength": 0.75,
      "before": [
        23.19,
        14.43,
        9.06
      ],
      "after": [
        7.07,
        10.01,
        9.06
      ],
      "cosine": 0.98666,
      "identity": "insightface-mbf",
      "landmarks": 478,
      "elapsed_ms": 656
    }
  },
  "90": {
    "images": {
      "before": "./samples/before-35.jpg",
      "mask": "./samples/mask-35.jpg",
      "sample": "./samples/sample-35.jpg",
      "heat": "./samples/heat-90.jpg",
      "after": "./samples/after-90.jpg"
    },
    "metrics": {
      "changed_pixels": 6018,
      "outside_pixels": 0,
      "strength": 0.9,
      "before": [
        23.19,
        14.43,
        9.06
      ],
      "after": [
        3,
        8.9,
        9.06
      ],
      "cosine": 0.98475,
      "identity": "insightface-mbf",
      "landmarks": 478,
      "elapsed_ms": 614
    }
  }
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
  message("点击「生成试妆」应用新强度。");
};
for (const btn of all("[data-level]")) btn.onclick = async () => {
  $("strength").value = btn.dataset.level;
  $("strength").oninput();
  if (example()) {
    const token = revision;
    try {
      sample(btn.dataset.level, token);
      if (token === revision) message("点击「生成试妆」可实时计算。");
    } catch (e) { if (token === revision) message(e.message); }
  }
};
$("evaluate").onchange = () => {
  ++revision;
  if (!$("evaluate").checked && result) {
    result.metrics.cosine = null;
    result.metrics.identity = "off";
    $("score").textContent = "未评估";
    $("scale").hidden = true;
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
    message("照片尚未上传。需要比较特征时，请勾选相似度。");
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
    if(!res.ok || !state.version?.startsWith("2.")) throw Error();
    runtime = state.runtime==="ecs" ? "云端" : "本机";
    service(true,runtime==="云端" ? "阿里云 ECS 后端在线" : "本机后端在线");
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
    service(true,runtime==="云端" ? "阿里云 ECS 后端在线" : "本机后端在线");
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
  const rows=[["导出时间","数据来源","计算方式","本人角度","强度","部位","原照色度距离","试妆后色度距离","身份余弦","自然度观察","变色像素","区域外变化","处理毫秒"]];
  regions.forEach((part,i)=>rows.push([new Date().toISOString(),type(),preset?"预计算":"实时",$("angle").value,m.strength,part,m.before[i],m.after[i],m.cosine??"未评估",$("natural").value,m.changed_pixels,m.outside_pixels,m.elapsed_ms]));
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(row=>row.join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  link.download="试妆实验-"+Math.round(m.strength*100)+"-"+Date.now()+".csv";
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
};
const lesson=[
  ["提取本人脸型、表情和明暗。","MediaPipe 分别定位两张脸。上妆范围由自拍的五官位置决定。"],
  ["从参考照中提取妆容风格。","在双唇、上眼睑和两颊取样，用色度中位数代表各处妆色。"],
  ["把参考风格与本人的面部特征结合。","按区域和强度调整颜色。边缘向内渐变，避开口腔和眼球。"],
  ["生成器根据融合特征合成妆后人像。","OpenCV 保留原有亮度通道和五官位置，调整色度后导出 JPEG。"]
];
const steps=all("#steps button");
steps.forEach((button,i)=>button.onclick=()=>{
  steps.forEach(b=>b.setAttribute("aria-pressed",b===button));
  $("theory").textContent=lesson[i][0];$("practice").textContent=lesson[i][1];
});
steps[0].click();
restore();check();

// Offline synthetic experiment. The live trial never reads or writes these images.
const trials = all(".trial-data tbody button");
trials.forEach((button, index) => {
  button.closest("tr").addEventListener("click", () => {
    trials.forEach(item => item.setAttribute("aria-pressed", item === button));
    $("lipCrop").style.backgroundPositionX = (40 + 20 * index) + "%";
    $("lipLabel").textContent = button.querySelector("b").textContent + " · " + button.lastChild.textContent;
  });
});
// Coordinates in the 144 x 80 crops from research_lips.py, first core then rim.
all(".lip-photos .crop").forEach((crop, index) => {
  const xs = index === 1 ? [56, 87] : [57, 87];
  const ys = index === 1 ? [26, 50, 18, 60] : [27, 49, 20, 58];
  for (const y of ys) for (const x of xs) {
    const dot = document.createElement("span");
    dot.style.left = (x + .5) / 144 * 100 + "%";
    dot.style.top = (y + .5) / 80 * 100 + "%";
    crop.append(dot);
  }
});
$("showSites").onchange = () => document.querySelector(".lip-photos").classList.toggle("sites-on", $("showSites").checked);
