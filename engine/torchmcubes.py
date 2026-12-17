"""CPU compatibility shim for TripoSR's torchmcubes import.

Compost uses PyMCubes for mesh extraction on its initial Windows runtime,
avoiding a native torchmcubes build during first launch.
"""

from __future__ import annotations

import numpy as np
import torch
import mcubes


def marching_cubes(volume: torch.Tensor, threshold: float = 0.0):
    """Run marching cubes on CPU and return tensors in TripoSR's expected format."""
    values = volume.detach().to(device="cpu").contiguous().numpy()
    vertices, triangles = mcubes.marching_cubes(values, float(threshold))
    vertices = np.asarray(vertices, dtype=np.float32)
    triangles = np.asarray(triangles, dtype=np.int64)
    return torch.from_numpy(vertices), torch.from_numpy(triangles)
