"""Sculpts the MOVA hand and writes src/assets/hand.bin.

The hand is a blend of simple rounded shapes, turned into smooth meshes.
Only needed when the shape changes:  pip install numpy scikit-image
"""

from pathlib import Path

import numpy as np
from skimage.measure import marching_cubes

STEP = 0.042
LOW, HIGH = np.array([-1.75, -1.35, -1.0]), np.array([1.55, 2.35, 1.35])
axes = [np.arange(a, b, STEP, dtype=np.float32) for a, b in zip(LOW, HIGH)]
P = np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1)


def capsule(a, b, ra, rb):
    a, b = np.float32(a), np.float32(b)
    ab = b - a
    t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(P - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)


def rounded_box(center, half, radius):
    q = np.abs(P - np.float32(center)) - (np.float32(half) - radius)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(axis=-1), 0) - radius


def blend(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


palm = rounded_box((0.05, 0.0, -0.05), (0.84, 0.82, 0.46), 0.4)
palm = blend(palm, capsule((-0.6, -0.12, -0.08), (-1.9, -0.3, -0.12), 0.56, 0.5), 0.35)

thumb = blend(
    capsule((-0.42, 0.12, 0.26), (-0.3, 0.98, 0.3), 0.4, 0.335),
    capsule((-0.3, 0.98, 0.3), (-0.46, 1.62, 0.16), 0.33, 0.315),
    0.24,
)
parts = [blend(palm, thumb, 0.24)]

# Each finger leaves the knuckle on the right and curls back across the front.
# Fingers stay separate surfaces, which keeps the grooves between them clean.
for y, radius, tip, reach in [
    (0.6, 0.232, -0.12, 1.0), (0.17, 0.242, -0.22, 1.08),
    (-0.26, 0.232, -0.15, 1.03), (-0.66, 0.2, 0.02, 0.9),
]:
    parts.append(blend(
        capsule((reach - 0.22, y, -0.12), (reach, y, 0.32), radius, radius),
        capsule((reach, y, 0.32), (tip, y - 0.02, 0.62), radius, radius * 0.97),
        0.2,
    ))

all_vertices, all_normals, all_faces, count = [], [], [], 0
for part in parts:
    vertices, faces, normals, _ = marching_cubes(part.astype(np.float32), 0.0, spacing=(STEP,) * 3)
    # Normals come from the shape itself, not the triangles, so the light falls evenly.
    a, b, c = (vertices[faces[:, i]] for i in range(3))
    if (np.cross(b - a, c - a) * normals[faces[:, 0]]).sum() < 0:
        normals = -normals
    all_vertices.append(vertices + LOW)
    all_normals.append(normals)
    all_faces.append(faces + count)
    count += len(vertices)
vertices, faces = np.concatenate(all_vertices), np.concatenate(all_faces)
assert len(vertices) < 65536, "too detailed for 16-bit indices"

SCALE = 8192  # shared with src/scene.ts
data = (
    np.uint32([len(vertices), faces.size]).tobytes()
    + np.int16(np.round(vertices * SCALE)).tobytes()
    + np.int16(np.round(np.concatenate(all_normals) * 32767)).tobytes()
    + np.uint16(faces).tobytes()
)
Path(__file__).parent.parent.joinpath("src/assets/hand.bin").write_bytes(data)
print(f"{len(vertices)} vertices, {len(faces)} faces, {len(data) // 1024} KB")
