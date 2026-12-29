"""Optional course evaluation. No enrollment, lookup, or storage of embeddings."""
import hashlib
from pathlib import Path

import cv2
import numpy as np

FILE = Path(__file__).parent / "models" / "w600k_mbf.onnx"
EXPECTED = "9cc6e4a75f0e2bf0b1aed94578f144d15175f357bdc05e815e5c4a02b319eb4f"
# Five-point 112 px reference coordinates from InsightFace face_align.py.
TEMPLATE = np.float32([[38.2946,51.6963],[73.5318,51.5014],[56.0252,71.7366],
                       [41.5493,92.3655],[70.7299,92.2041]])


def load_model():
    if not FILE.is_file():
        return None
    if hashlib.sha256(FILE.read_bytes()).hexdigest() != EXPECTED:
        raise RuntimeError("Unexpected face embedding model checksum")
    net = cv2.dnn.readNetFromONNX(str(FILE))
    net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)
    net.setInput(np.zeros((1,3,112,112), np.float32))
    if net.forward().shape != (1,512):
        raise RuntimeError("Unknown embedding model output")
    return net


def compare(net, source, result, points):
    # No geometric warping in the transfer. Apply exactly the same crop to both.
    matrix, _ = cv2.estimateAffinePartial2D(points[[468,473,1,61,291]].astype(np.float32),
                                            TEMPLATE, method=cv2.LMEDS)
    if matrix is None:
        raise ValueError("alignment")
    def embedding(image):
        crop = cv2.warpAffine(image, matrix, (112,112))
        net.setInput(cv2.dnn.blobFromImage(crop, 1/127.5, (112,112), (127.5,)*3, swapRB=True))
        vec = net.forward().reshape(-1)
        norm = np.linalg.norm(vec)
        if not np.isfinite(norm) or norm < 1e-8:
            raise ValueError("embedding")
        return vec / norm
    try:
        cosine = embedding(source) @ embedding(result)
        return round(float(np.clip(cosine, -1, 1)), 5)
    finally:
        net.setInput(np.zeros((1,3,112,112), np.float32))
        net.forward()
