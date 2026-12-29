"""CPU makeup lab. The original JPEG endpoint and the classroom UI share this pipeline."""
import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path
from time import perf_counter

import cv2
import mediapipe as mp
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

import identity
import makeup

MAX_BYTES = 8 * 1024 * 1024
MIME = {"image/jpeg", "image/png", "image/webp"}
VERSION = "2.1.0"
SAMPLES = Path(__file__).parent / "docs"
cv2.setNumThreads(1)


@asynccontextmanager
async def lifespan(app):
    app.state.lock = asyncio.Lock()
    app.state.active = 0
    app.state.net = identity.load_model()
    yield
    app.state.net = None


app = FastAPI(title="仿妆实验室", version=VERSION, lifespan=lifespan)


@app.middleware("http")
async def limits(request, call_next):
    if request.method != "POST":
        return await call_next(request)
    size = request.headers.get("content-length", "")
    if not size.isdigit() or "transfer-encoding" in request.headers:
        return JSONResponse({"detail":"请通过网页表单上传照片"}, status_code=411)
    if len(size) > 9 or int(size) > MAX_BYTES * 2 + 65536:
        return JSONResponse({"detail":"请求太大，每张图片上限 8 MiB"}, status_code=413)
    if app.state.active >= 3:
        return JSONResponse({"detail":"当前实验较多，请稍等再试"}, status_code=429)
    app.state.active += 1
    try:
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response
    finally:
        app.state.active -= 1


origins = [x.strip() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip()]
if origins:
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=False,
                       allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


@app.get("/api/health")
def health():
    return {"status":"ok", "runtime":os.getenv("MAKEUP_RUNTIME", "local"), "version":VERSION,
            "engine":"opencv-mediapipe-cpu", "model":"traditional-image-processing",
            "identity": "insightface-mbf" if app.state.net is not None else None}


def process(source, reference, strength, explain, evaluate):
    start = perf_counter()
    src, ref = makeup.decode(source, "本人照"), makeup.decode(reference, "参考照")
    with mp.solutions.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=2,
            refine_landmarks=True, min_detection_confidence=0.55) as mesh:
        sp = makeup.landmarks(src, mesh, "本人照")
        rp = makeup.landmarks(ref, mesh, "参考照")
    regions, weights = makeup.masks(src, sp)
    samples, _ = makeup.masks(ref, rp)
    target, before = makeup.chroma(ref, samples), makeup.chroma(src, regions)
    out = makeup.tint(src, weights, target, before, strength)
    data = makeup.jpeg(out)
    if not explain:
        return Response(data, media_type="image/jpeg")
    result = makeup.report(src, ref, sp, rp, out, regions, weights, samples, strength, target, before)
    result["images"]["after"] = makeup.url(data)
    metrics = result["metrics"]
    metrics.update(cosine=None, identity="off", landmarks=len(sp))
    if evaluate:
        metrics["identity"] = "unavailable"
        if app.state.net is not None:
            try:
                returned = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
                metrics["cosine"] = identity.compare(app.state.net, src, returned, sp)
                metrics["identity"] = "insightface-mbf"
            except (cv2.error, ValueError):
                metrics["identity"] = "failed"
    metrics["elapsed_ms"] = round((perf_counter()-start)*1000)
    return JSONResponse(result)


async def run(source, reference, strength, explain=False, evaluate=False):
    if any(f is not None and f.content_type not in MIME for f in (source, reference)):
        raise HTTPException(415, "仅支持 JPEG、PNG 和 WebP 图片")
    async with app.state.lock:
        a = await source.read(MAX_BYTES+1) if source else (SAMPLES / "demo-source.jpg").read_bytes()
        b = await reference.read(MAX_BYTES+1) if reference else (SAMPLES / "demo-reference.jpg").read_bytes()
        if max(len(a),len(b)) > MAX_BYTES:
            raise HTTPException(413, "每张图片不能超过 8 MiB")
        return await run_in_threadpool(process, a, b, strength, explain, evaluate)


@app.post("/api/transfer", response_class=Response,
          responses={200: {"content":{"image/jpeg":{"schema":{"type":"string","format":"binary"}}}}})
async def transfer(source: UploadFile = File(...), reference: UploadFile = File(...),
                   strength: float = Form(0.55, ge=0.1, le=0.9)):
    """只返回妆后 JPEG，兼容第一版客户端。"""
    return await run(source, reference, strength)


@app.post("/api/analyze")
async def analyze(source: UploadFile | None = File(None), reference: UploadFile | None = File(None),
                  source_demo: bool = Form(False), reference_demo: bool = Form(False),
                  strength: float = Form(0.75, ge=0.1, le=0.9),
                  evaluate: bool = Form(False, description="经本人同意后才启用身份特征对比")):
    """返回原照、结果、取色区、上妆区、差异图、原算法对照以及评估指标。"""
    if (source is None) != source_demo or (reference is None) != reference_demo:
        raise HTTPException(422, "每个位置需指定一张照片或选用示例")
    return await run(source, reference, strength, True, evaluate)


# Register last: keep /docs for Swagger and never serve the project root or model files.
app.mount("/", StaticFiles(directory=Path(__file__).parent / "docs", html=True), name="web")
