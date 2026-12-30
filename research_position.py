"""Reproduce the section 04 position test with colour samples, without photos."""
import numpy as np

from makeup import chroma


PALETTE = ("F4C8B6", "D77E7E", "94304F")


def measure(order):
    # Equal numbers of each colour. Sixteen samples per zone satisfy the
    # minimum size in makeup.median. The backend expects BGR, not RGB.
    swatches = [list(bytes.fromhex(PALETTE[i]))[::-1] for i in order]
    samples = np.repeat(np.array([swatches], dtype=np.uint8), 16, axis=0)
    columns = np.indices(samples.shape[:2])[1]
    whole = np.ones(samples.shape[:2], dtype=bool)
    zones = [columns == i for i in range(3)]
    colors = chroma(samples, [whole, *zones])
    return colors[0], colors[1:]


if __name__ == "__main__":
    a, regions_a = measure([0, 1, 2])
    b, regions_b = measure([0, 2, 1])
    print("OpenCV Lab (a, b)     whole / inner, middle, outer")
    print("A", a.tolist(), regions_a.tolist())
    print("B", b.tolist(), regions_b.tolist())
    np.testing.assert_array_equal(a, b)
    np.testing.assert_array_equal(regions_a, regions_b[[0, 2, 1]])
    assert not np.array_equal(regions_a, regions_b)
