# 仿妆实验室 · 人工智能概论作业三

[进入试妆台](https://hhfree1.github.io/makeup-lab/) · [课程作业目录](https://hhfree1.github.io/hhh-ai-homework/) · [实验导览](项目导览.md) · [思考记录](思考记录.md)

**怎样让同一套参考妆容适合不同的五官？** 试妆台已经能沿本人的轮廓迁移参考唇色、眼影和底色，并比较妆前妆后的人脸特征。下一步想把妆容的局部浓淡和位置对应到不同眼形、唇形与脸型上。

直接用合成样例即可体验，无需登录。把强度调到 70%，点击生成，拖动分界线比较原照与试妆结果。再看取色区、上妆区和变化热图，记录自然度并导出 CSV。

## 网站的分工

| 部分 | 职责 | 本项目的选择 |
|---|---|---|
| 前端 | 浏览器中能看到、能操作的界面 | GitHub Pages 托管 HTML、CSS、JavaScript，提供选图、调强度和结果对比 |
| 后端 | 接收请求、执行计算并返回结果 | 我把 Python 后端部署在阿里云 ECS。Nginx 接收 HTTPS 请求，Uvicorn 运行 FastAPI，服务器用 CPU 处理照片 |
| 数据库 | 长期保存和查询账号、历史记录等数据 | 本实验无需登录或查询历史，未接入数据库。CSV 由浏览器下载到用户设备 |

## 方法与边界

- MediaPipe Face Mesh 定位两张照片各自的五官。参考图只提供颜色，位置来自本人照。OpenCV 抠出双唇、上眼睑和面部皮肤，剔除口腔、眼球和眉毛，在掩膜内部向边缘递减权重。
- 分区统计 Lab 色度中位数，按区域权重和强度迁移 a、b 差值，保留原有 L 通道和几何位置。口红比皮肤的权重大。取色受光照影响，无法精确还原眼线、修容与亮片。
- 可选评估将本人照与返回的 JPEG 做五点对齐，通过 InsightFace 轻量 MBF 分别提取 512 维特征，计算余弦相似度。分数不能当作身份概率，也无法独立证明两张照片是同一人。
- 本项目使用传统图像方法近似美妆迁移，用于演示与原理学习。BeautyGAN 可使用未配对的有妆、无妆照片训练。本项目没有训练或运行其生成器与判别器。网页的四步流程是内容与风格分解的教学示意。
- 默认页面的三档合成样例来自本项目真实计算，明确标注「预计算示例」。点击生成会发出新请求，失败不会把预览冒充为实时结果。AI 合成人像不计为实地采集。

## 课堂展示与拓展实验

| 展示环节 | 在网页上可以做什么 |
|---|---|
| [方法对比](https://hhfree1.github.io/makeup-lab/#method) | 对照 BeautyGAN 与本作业的取舍，展开四步图解，查看内容与风格怎样结合。 |
| [在线试妆](https://hhfree1.github.io/makeup-lab/#studio) | 设置照片和强度，生成后拖动分界线看妆前妆后。 |
| [实验过程](https://hhfree1.github.io/makeup-lab/#process) | 逐步查看当前试妆的关键点、两图区域、变化热图和可选特征评估。中间图复用同一次返回，切换步骤无需再上传。 |
| [效果分析](https://hhfree1.github.io/makeup-lab/#report) | 结合本次试妆的色距变化、可选人脸特征相似度，独立判断妆容的自然度。 |
| [局限与构想](https://hhfree1.github.io/makeup-lab/#research) | 用三块颜色验证位置丢失，对照 PSGAN 的空间对应与我的分区构想。切换 1 区和 3 区，再改变眼形。眼妆示意由浏览器绘制，照片试妆尚未实现渐变适配。 |
| [局部对照](https://hhfree1.github.io/makeup-lab/#lipStudy) | 点选 A 到 D 切换固定合成图的唇部结果，勾选“显示测量点”。这项实验只测分区与减权的局部影响。 |

安装下方依赖后，在项目目录执行以下命令。第一条用三种等量颜色调用试妆台的取色函数，验证整区色度相同、分区色度顺序不同。第二条用内置合成人像做唇色实验。

```powershell
.\.venv\Scripts\python.exe research_position.py
.\.venv\Scripts\python.exe research_lips.py
```

唇色脚本默认仅打印数据。加上 `--write-preview` 会更新网页的合成唇部图 `docs/samples/lips.png`。脚本先核对两张内置合成图的校验值，无法读取自选照片。未安装可选的 MBF 模型时，余弦值为空。

脚本核对 A 与试妆台算法逐像素相同，并验证各组只改变唇部。网页的表格记录一次固定条件的结果，实验不会接收试妆台上传的新图。测量定义、数据和局限见[思考记录](思考记录.md)。更改实验参数后，需同时复核表中数据与图上测量点。

## 本机运行

在 Windows PowerShell 中进入项目文件夹，用 Python 3.12 创建独立环境。已有虚拟环境时跳过第一行。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000
```

打开 [本机试妆台](http://127.0.0.1:8000/)。[健康状态](http://127.0.0.1:8000/api/health) 中 local 表示本机，ecs 表示云端。开发用的 [Swagger](http://127.0.0.1:8000/docs) 保留在私有入口。按 Ctrl+C 结束本机服务。

### 身份评估模型（可选）

[InsightFace 官方权重](https://github.com/deepinsight/insightface#license)仅限非商业研究，使用前核对许可。本仓库不再分发权重。若用途符合条件，从[官方 buffalo_sc.zip](https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_sc.zip) 取出 `w600k_mbf.onnx` 放入 `models/`，重启服务即可。文件校验值见 [identity.py](identity.py)。不放模型也可试妆，实时身份评估将显示未评估。预计算示例则保留生成时的指标。

## API 与隐私

|入口|用途|
|---|---|
|GET /api/health|版本、运行位置与可用的评估模型|
|POST /api/analyze|网页调用，返回 JSON，含 JPEG 数据链接和指标|
|POST /api/transfer|上传两张照片，返回妆后 JPEG，仅限本机和 SSH 通道|

POST 使用 `multipart/form-data`。文件字段为 `source`（本人照）和 `reference`（参考照），`strength` 取 0.10 至 0.90。每张上限 8 MiB、2000 万像素，服务处理时长边不超过 800 像素。

`/api/analyze` 可用 `source_demo=true` 或 `reference_demo=true` 代替对应文件，每个位置只选一种。身份评估参数 `evaluate` 默认关闭。以下命令使用两张合成示例，在本机接口验证 70% 强度并打开评估。

```powershell
curl.exe -fsS -F source_demo=true -F reference_demo=true -F strength=0.70 -F evaluate=true http://127.0.0.1:8000/api/analyze | ConvertFrom-Json | Select-Object -ExpandProperty metrics
```

自选照片默认关闭身份特征比较。只使用获准用于本实验的照片。应用不将图片、结果和向量写入图库或数据库。上传组件可能使用临时文件，云端服务提供独立的内存临时目录，关闭访问日志和代理缓冲。用户主动下载的结果和 CSV 由用户保管。请勿把私人照片、服务器凭据或模型权重提交到 Git。

## Ubuntu 22.04 部署和更新

上传以下文件至 ECS 上独立的私有目录，保留目录结构。只更新本地代码或 GitHub 不会刷新云端的 Python 进程。

- app.py、makeup.py、identity.py、requirements.txt、deploy_ubuntu.sh
- `docs/` 下的 index.html、lab.js、lab.css、demo-source.jpg、demo-reference.jpg、三份 `preview-*.json` 和 `samples/` 目录
- 可选的 models/w600k_mbf.onnx（仅在符合许可的环境）

在上传目录中执行以下命令。脚本创建独立发布目录、虚拟环境和低权限账户，健康检查失败时回退到已有部署。用自己的网站部署时替换 Origin，不要带路径。

```bash
sudo bash ./deploy_ubuntu.sh https://hhfree1.github.io
systemctl is-active makeup-api nginx makeup-renew.timer
curl -fsS http://127.0.0.1:8000/api/health
```

本实例的 Uvicorn 仅绑定 127.0.0.1:8000，Nginx 提供 TLS 和限流。安全组入方向允许 TCP 80 和 443，80 只提供 ACME 验证，443 只转发 health 和 analyze。不要放行 8000 或 18000。SSH 管理入口应限管理员来源。网站的 Origin 限制服务于浏览器跨域控制，无法代替用户认证。接口是公开的，课程结束后建议关闭公网演示，避免额外费用。

[反向代理模板](makeup-nginx.conf) 中的 `__IP__` 要替换成所用证书对应的公网 IP，在 http 上下文加载。需含限流模块的 nginx-core。使用 [Certbot 短期 IP 证书](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)，已部署的 makeup-renew.timer 每日检查两次，成功续期后重载 Nginx。可用以下命令核对。公网 IP 变更时同步更新证书、代理模板、docs/lab.js 的 API 地址和本机 .ecs-target。

```bash
sudo nginx -t
systemctl list-timers makeup-renew.timer
sudo /opt/makeup-certbot/bin/certbot renew --cert-name makeup-lab-ip --dry-run
```

GitHub Pages 从 main 分支的 `/docs` 目录发布。首页链接位于 hhh-ai-homework 仓库的 index.html。前端改动推送后检查 Pages 构建状态，并在正式页面点击生成。修改调色算法或返回结构时，重新计算合成样例，同步更新 `samples/`、`preview-*.json` 和 lab.js 中的 `previews`。

### 管理者私密入口

在本机创建 .ecs-target 文件，内容仅一行 `用户名@已核实的服务器地址`。确认 SSH 主机指纹并登录过一次后，双击「打开云端后端.cmd」并保持窗口开启，可访问 [SSH 试妆台](http://127.0.0.1:18000/) 和 [私有调试文档](http://127.0.0.1:18000/docs)。不要把此入口交给老师。关闭窗口只会断开通道，云端 systemd 服务继续运行。

## 参考资料

- [MediaPipe 人脸几何论文](https://arxiv.org/abs/1907.06724)、[Face Mesh 实现](https://github.com/google-ai-edge/mediapipe/blob/master/docs/solutions/face_mesh.md)、[OpenCV 颜色转换](https://docs.opencv.org/4.x/d8/d01/group__imgproc__color__conversions.html)、[FastAPI](https://fastapi.tiangolo.com/)。
- [InsightFace 模型说明](https://github.com/deepinsight/insightface/tree/master/model_zoo)、[五点标准坐标](https://github.com/deepinsight/insightface/blob/master/python-package/insightface/utils/face_align.py)、[ArcFace 论文](https://arxiv.org/abs/1801.07698)。ArcFace 介绍训练损失，网页显示的是预训练 MBF 输出的特征之间的余弦值。
- [BeautyGAN 原论文](https://doi.org/10.1145/3240508.3240618)、[BeautyREC](https://li-chongyi.github.io/BeautyREC_files/) 供原理与评估设计参考。
- 调研过 [Virtual_Makeup](https://github.com/Jayanths9/Virtual_Makeup) 与 [Virtual-Makeup2](https://github.com/bansanshi/Virtual-Makeup2)。没有复制这两个项目的代码。
