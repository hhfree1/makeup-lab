"""局部调色和对照实验。所有像素统计均在缩放后、JPEG 编码前计算。"""
import base64
import io
import cv2
import numpy as np
from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from baseline import original

OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,
        152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
OUTER = [61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146]
INNER = [78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95]
# 每组依次为上眼缘、下眼缘、眉下缘、眉上缘，均按画面从左到右排列。
EYES = [
    ([33,246,161,160,159,158,157,173,133], [7,163,144,145,153,154,155],
     [46,53,52,65,55], [70,63,105,66,107]),
    ([362,398,384,385,386,387,388,466,263], [382,381,380,374,373,390,249],
     [285,295,282,283,276], [336,296,334,293,300]),
]
PALETTE = [(113,66,222), (221,141,92), (221,141,92), (94,184,241)]  # BGR


def decode(data, label):
    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as im:
            if im.width * im.height > 20_000_000 or max(im.size) > 10000:
                raise HTTPException(413, f"{label}像素过多，请先缩小至 2000 万像素以内")
            if getattr(im, "is_animated", False) or min(im.size) < 128:
                raise HTTPException(422, f"{label}请用短边至少 128 像素的静态照片")
            im.draft("RGB", (800, 800))
            im.thumbnail((800, 800), Image.Resampling.LANCZOS)
            return cv2.cvtColor(np.asarray(ImageOps.exif_transpose(im).convert("RGB")), cv2.COLOR_RGB2BGR)
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, SyntaxError):
        raise HTTPException(400, f"{label}损坏或格式不受支持，请使用 JPEG、PNG 或 WebP") from None


def landmarks(image, mesh, label):
    faces = mesh.process(cv2.cvtColor(image, cv2.COLOR_BGR2RGB)).multi_face_landmarks
    if not faces:
        raise HTTPException(422, f"{label}未检测到清晰人脸，请换光线均匀、无遮挡的近正面照")
    if len(faces) != 1:
        raise HTTPException(422, f"{label}检测到多人，请先裁成单人照片")
    h, w = image.shape[:2]
    points = np.rint([(p.x*(w-1), p.y*(h-1)) for p in faces[0].landmark]).astype(np.int32)
    eyes = [np.linalg.norm(points[a]-points[b]) for a,b in [(33,133),(362,263)]]
    if min(eyes) < 14 or min(eyes) < 0.48 * max(eyes):
        raise HTTPException(422, f"{label}人脸太小或偏转较大，请靠近镜头并正对相机")
    return points


def masks(image, pts):
    shape = image.shape[:2]
    def poly(coords):
        layer = np.zeros(shape, np.uint8)
        cv2.fillPoly(layer, [np.rint(coords).astype(np.int32)], 255)
        return layer

    width = np.linalg.norm(pts[234] - pts[454])
    lips = poly(pts[OUTER]) & ~poly(pts[INNER])
    skin = poly(pts[OVAL]) & ~poly(pts[OUTER])
    lids = []
    for top, bottom, brow, brow_top in EYES:
        eye = poly(pts[top + bottom[::-1]])
        brow_region = poly(pts[brow + brow_top[::-1]])
        edge = pts[top]
        # 将眉毛下缘的五个点插值为九个，得到随眼睛大小和倾斜变化的眼影带。
        browline = np.asarray([np.interp(np.linspace(0, 4, len(top)), np.arange(5), col)
                               for col in pts[brow].T]).T
        band = poly(np.vstack((edge, (0.45 * edge + 0.55 * browline)[::-1])))
        lid = band & ~eye & ~brow_region & skin
        lids.append(lid)
        skin &= ~(eye | lid | brow_region)
    cheeks = np.zeros(shape, np.uint8)
    for indices in ([50, 205, 123, 117], [280, 425, 352, 346]):
        center = tuple(np.rint(pts[indices].mean(axis=0)).astype(int))
        cv2.circle(cheeks, center, max(3, round(width * 0.065)), 255, -1)
    # 距离变换只向内羽化，口腔、眼球和面部以外的权重始终为零。
    areas = [lips, *lids, skin]
    weights = [np.minimum(1, cv2.distanceTransform(m, cv2.DIST_L2, 5) / max(1.0, width * radius))
               for m, radius in zip(areas, (0.009, 0.014, 0.042))]
    return [lips, *lids, cheeks & skin], weights


def median(lab, m):
    sample = lab[m > 0]
    if len(sample) < 12:
        raise HTTPException(422, "可用的眼、唇或面颊区域过小，请用更清晰的单人近照")
    low, high = np.percentile(sample[:, 0], [10, 90])
    return np.median(sample[(sample[:,0] >= low) & (sample[:,0] <= high), 1:], axis=0)


def chroma(img, regions):
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    return np.array([median(lab, m) for m in regions], dtype=np.float32)


def tint(src, weights, target, current, strength):
    lab = cv2.cvtColor(src, cv2.COLOR_BGR2LAB)
    ab = lab[...,1:].astype(np.float32)
    moved = np.zeros(src.shape[:2], bool)
    for weight, delta, gain, cap in zip(weights, target-current, (1., .74, .74, .32), (52, 32, 32, 18)):
        shift = delta * min(1., cap / max(float(np.linalg.norm(delta)), 1.)) * strength * gain
        if np.any(shift):
            ab += weight[...,None] * shift
            moved |= weight > 0
    new = np.clip(np.rint(ab), 0, 255).astype(np.uint8)
    moved &= np.any(new != lab[...,1:], axis=2)
    lab[...,1:] = new
    out = src.copy()
    out[moved] = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)[moved]
    return out


def jpeg(img):
    ok, encoded = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 94])
    if not ok:
        raise HTTPException(500, "图片编码失败，请重试")
    return encoded.tobytes()


def url(data):
    return "data:image/jpeg;base64," + base64.b64encode(data).decode("ascii")


def overlay(img, masks, points=None):
    out = img.astype(np.float32)
    for mask, ink in reversed(list(zip(masks, PALETTE))):
        alpha = mask.astype(np.float32) / (255 if mask.dtype == np.uint8 else 1)
        alpha = alpha[..., None] * (.32 if ink == PALETTE[-1] else .76)
        out = out * (1 - alpha) + np.asarray(ink, dtype=np.float32) * alpha
    out = out.astype(np.uint8)
    if points is not None:
        for idx in [*OUTER, *INNER, *OVAL, *EYES[0][0], *EYES[1][0], 468, 473, 1]:
            cv2.circle(out, tuple(points[idx]), 1, (253,253,253), -1, cv2.LINE_AA)
    return url(jpeg(out))


def report(src, ref, sp, rp, out, regions, weights, samples, strength, target, before):
    diff = cv2.absdiff(out, src).max(axis=2)
    heat = cv2.applyColorMap(np.minimum(diff.astype(np.int16) * 6, 255).astype('uint8'), cv2.COLORMAP_INFERNO)
    heat[diff == 0] = (25, 18, 25)
    active = np.maximum.reduce(weights) > 0
    metrics = {
        "changed_pixels": int(np.count_nonzero(diff)),
        "outside_pixels": int(np.count_nonzero(diff[~active])),
        "strength": strength
    }
    images = dict(before=url(jpeg(src)), mask=overlay(src, weights, sp), sample=overlay(ref, samples, rp),
                  heat=url(jpeg(heat)))
    def distances(colors):
        d = np.linalg.norm(colors-target, axis=1)
        return [round(float(x), 2) for x in (d[0], (d[1]+d[2])/2, d[3])]
    metrics["before"] = distances(before)
    metrics["after"] = distances(chroma(out, regions))
    try:
        old, old_weights = original(src, ref, sp, rp, strength)
        images.update(old=url(jpeg(old)), old_mask=overlay(src, old_weights))
        metrics["old"] = distances(chroma(old, regions))
    except HTTPException:
        metrics["old"] = None
    return {"images": images, "metrics": metrics}
