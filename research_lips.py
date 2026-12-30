"""Fixed 2 x 2 lip-colour experiment. Uses only the two bundled synthetic images."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np

import identity
import makeup


DOCS = Path(__file__).resolve().parent / "docs"
STRENGTH = .75
DEMOS = {
    'source': '537045256c20d44e221ee737c4c28a1786dc4330701b352cc6579d01ae6f1fa3',
    'reference': '550953e00d2da4bdaa63c7480577ce9c689ee8d7658a75f6405443391ef28555',
}
# Fixed before testing. On each 400 x 800 image, sample four 3 x 3 patches
# in the lip body and four near the outer outline. Not the fitting masks.
SOURCE = [[(200, 462), (230, 462), (200, 484), (230, 484)],
          [(200, 455), (230, 455), (200, 493), (230, 493)]]
REFERENCE = [[(195, 461), (226, 461), (195, 485), (226, 485)],
             [(195, 453), (226, 453), (195, 495), (226, 495)]]


def ab(image):
    return cv2.cvtColor(image, cv2.COLOR_BGR2LAB)[..., 1:].astype(np.float32)


def patches(colors, sites):
    return np.array([[np.median(colors[y-1:y+2, x-1:x+2], axis=(0, 1))
                      for x, y in row] for row in sites])


def zones(mask):
    distance = cv2.distanceTransform(mask, cv2.DIST_L2, 5)
    depth = distance / distance.max()
    # A continuous blend between edge and core avoids a hard colour seam.
    blend = np.clip((depth - .30) / .20, 0, 1)
    return [(mask > 0) & (depth < .40), depth >= .40], blend


def experiment(src, ref, sp, rp, net):
    regions, weights = makeup.masks(src, sp)
    samples, _ = makeup.masks(ref, rp)
    lips = regions[0] > 0
    before = makeup.chroma(src, regions)
    target = makeup.chroma(ref, samples)
    standard = makeup.tint(src, weights, target, before, STRENGTH)
    parts, blend = zones(regions[0])
    ref_parts, _ = zones(samples[0])
    offsets = makeup.chroma(ref, ref_parts) - makeup.chroma(src, parts)
    reference = patches(ab(ref), REFERENCE)
    original = ab(src)

    def distances(colors):
        delta = patches(colors, SOURCE) - reference
        return [round(float(x), 2) for x in np.linalg.norm(delta, axis=2).mean(axis=1)]

    # Mirror makeup.tint's lip clipping, quantisation and colour conversion.
    # The equality check below guards against drift in the baseline.
    def shift(delta):
        return delta * min(1., 52 / max(float(np.linalg.norm(delta)), 1.)) * STRENGTH

    mix = blend[lips, None]
    two = (1 - mix) * shift(offsets[0]) + mix * shift(offsets[1])
    one = shift(target[0] - before[0])
    lab = cv2.cvtColor(src, cv2.COLOR_BGR2LAB)
    stats = {"original": distances(original)}
    images = [src, ref]
    for label, split, reduce in [('A', False, False), ('B', True, False),
                                  ('C', False, True), ('D', True, True)]:
        weight = weights[0][lips, None] * ((.5 + .5 * mix) if reduce else 1.)
        changed = np.rint(original[lips] + weight * (two if split else one))
        lab[lips, 1:] = np.clip(changed, 0, 255).astype(np.uint8)
        out = standard.copy()
        out[lips] = src[lips]
        active = lips & np.any(lab[..., 1:] != original, axis=2)
        out[active] = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)[active]
        if label == 'A' and not np.array_equal(out, standard):
            raise ValueError("Control does not match the production algorithm")
        if not np.array_equal(out[~lips], standard[~lips]):
            raise ValueError("Non-lip pixels changed between groups")
        colors = ab(out)
        returned = cv2.imdecode(np.frombuffer(makeup.jpeg(out), np.uint8), cv2.IMREAD_COLOR)
        stats[label] = dict(
            core_edge=distances(colors),
            mean_change=round(float(np.linalg.norm(colors[lips] - original[lips], axis=1).mean()), 2),
            cosine=identity.compare(net, src, returned, sp) if net is not None else None,
        )
        images.append(out)
    return stats, images


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write-preview', action='store_true', help='Export the synthetic lip crops')
    args = parser.parse_args()
    cv2.setNumThreads(1)
    images = []
    for key, digest in DEMOS.items():
        data = (DOCS / f'demo-{key}.jpg').read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError('Only the two original synthetic images can be used')
        images.append(makeup.decode(data, key))
    src, ref = images
    if src.shape != (800, 400, 3) or src.shape != ref.shape:
        raise ValueError("Fixed measurement points require both original demo images")
    with mp.solutions.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=2,
            refine_landmarks=True, min_detection_confidence=.55) as mesh:
        sp = makeup.landmarks(src, mesh, 'source')
        rp = makeup.landmarks(ref, mesh, 'reference')
    stats, images = experiment(src, ref, sp, rp, identity.load_model())
    print(json.dumps(stats, indent=2))
    if args.write_preview:
        # Source, reference, A, B, C, D. Display the same pixels we measured.
        crops = [img[435:515, x-72:x+72] for img, x in zip(images, [215, 211, 215, 215, 215, 215])]
        (DOCS / 'samples' / 'lips.png').write_bytes(cv2.imencode('.png', np.hstack(crops))[1].tobytes())


if __name__ == '__main__':
    main()
