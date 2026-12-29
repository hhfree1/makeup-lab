'''Original color processing retained for same-input comparisons.'''
import cv2
import numpy as np
from fastapi import HTTPException

def polygon_mask(shape, landmarks, indices, blur=3):
    mask = np.zeros(shape[:2], np.uint8)
    cv2.fillPoly(mask, [landmarks[np.asarray(indices, dtype=np.int32)]], 255)
    if blur:
        mask = cv2.GaussianBlur(mask, (0, 0), blur)
    return mask


def median_lab_chroma(image, mask):
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    pixels = lab[mask > 127]
    if len(pixels) < 10:
        return None
    # Trim extreme highlight/shadow pixels before computing representative color.
    lum = pixels[:, 0]
    pixels = pixels[(lum > np.percentile(lum, 10)) & (lum < np.percentile(lum, 90))]
    return np.median(pixels[:, 1:3], axis=0) if len(pixels) else None


def tint_lab(image, chroma, amount):
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB).astype(np.float32)
    lab[:, :, 1:3] = (1 - amount) * lab[:, :, 1:3] + amount * chroma
    return cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)


def original(source, reference, src_pts, ref_pts, strength):
    # MediaPipe Face Mesh contours: outer lips, left/right eye contours and face oval.
    lips = [61,146,91,181,84,17,314,405,321,375,291,308,324,318,402,317,14,87,178,88,95,78]
    left_eye = [33,160,158,133,153,144,163,7,246,161,159,145,154,155]
    right_eye = [362,385,387,263,373,380,382,398,384,386,374,381]
    oval = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]

    ref_lip = median_lab_chroma(reference, polygon_mask(reference.shape, ref_pts, lips, 1))
    ref_eye_masks = [polygon_mask(reference.shape, ref_pts, left_eye, 1), polygon_mask(reference.shape, ref_pts, right_eye, 1)]
    eye_colors = [median_lab_chroma(reference, m) for m in ref_eye_masks]
    # Sample both cheeks inside the face oval, avoiding eyes, nose, and mouth.
    cheek_indices = [50,101,118,117,123,147,187,205,36,206,216,212,214,192,147,123,116,111,117,118,50,
                     280,330,347,346,352,376,411,425,266,426,436,432,434,416,376,352,345,340,346,347,280]
    ref_skin = median_lab_chroma(reference, polygon_mask(reference.shape, ref_pts, cheek_indices, 2))
    if ref_lip is None or any(c is None for c in eye_colors) or ref_skin is None:
        raise HTTPException(422, "无法稳定提取参考妆容颜色，请更换清晰、无遮挡的正脸参考图")

    out = source.copy()
    # Subtle skin-tone transfer restricted to the face oval; keep luminance/texture.
    face_mask = polygon_mask(source.shape, src_pts, oval, 9)
    exclusions = np.zeros(source.shape[:2], np.uint8)
    for group in (lips, left_eye, right_eye):
        cv2.fillPoly(exclusions, [src_pts[np.asarray(group)]], 255)
    face_mask[exclusions > 0] = 0
    skin_tinted = tint_lab(source, ref_skin, min(0.13, strength * 0.13))
    alpha = (face_mask.astype(np.float32) / 255 * min(1.0, strength))[:, :, None]
    out = np.clip(out.astype(np.float32) * (1 - alpha) + skin_tinted.astype(np.float32) * alpha, 0, 255).astype(np.uint8)

    # Apply reference chroma to corresponding semantic regions while preserving source L.
    for indices, color, max_amount in [(lips, ref_lip, 0.62), (left_eye, eye_colors[0], 0.26), (right_eye, eye_colors[1], 0.26)]:
        mask = polygon_mask(source.shape, src_pts, indices, 3).astype(np.float32) / 255
        tinted = tint_lab(out, color, min(max_amount, strength * max_amount))
        alpha = (mask * min(1.0, strength * 1.4))[:, :, None]
        out = np.clip(out.astype(np.float32) * (1 - alpha) + tinted.astype(np.float32) * alpha, 0, 255).astype(np.uint8)

    return out, [polygon_mask(source.shape, src_pts, group, 3) for group in (lips, left_eye, right_eye)] + [face_mask]
