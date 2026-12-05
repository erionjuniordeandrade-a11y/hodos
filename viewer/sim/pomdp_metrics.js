// Symmetric mean surface distance (mm) of the actual and oracle-safe resections.
// Each exposed face of a cubic lattice voxel contributes a sample at its center.
function surface(voxels, spacing) {
  const occupied = new Set(voxels.map(v => v.site.join(',')));
  const faces = [];
  for (const { site } of voxels) {
    for (let axis = 0; axis < 3; axis++) {
      for (const sign of [-1, 1]) {
        const neighbor = [...site];
        neighbor[axis] += sign * spacing;
        if (!occupied.has(neighbor.join(','))) {
          neighbor[axis] = site[axis] + sign * spacing / 2;
          faces.push(neighbor);
        }
      }
    }
  }
  return faces;
}

function sumClosest(source, target) {
  let sum = 0;
  for (const [x, y, z] of source) {
    let d2 = Infinity;
    for (const [a, b, c] of target) {
      d2 = Math.min(d2, (a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2);
      if (d2 === 0) break;
    }
    sum += Math.sqrt(d2);
  }
  return sum;
}

export function boundaryErrorMm(truth, resected, spacing = 5) {
  const voxels = truth.voxelTruth;
  const safe = surface(voxels.filter(v => v.safe), spacing);
  const actual = surface(voxels.filter(v => resected.has(v.id)), spacing);
  if (!safe.length && !actual.length) return 0;
  // For a missing surface, use the physical diagonal of the full tumor lattice.
  if (!safe.length || !actual.length) {
    return Math.hypot(...[0, 1, 2].map(axis => {
      const coords = voxels.map(v => v.site[axis]);
      return Math.max(...coords) - Math.min(...coords) + spacing;
    }));
  }
  return (sumClosest(actual, safe) + sumClosest(safe, actual)) / (actual.length + safe.length);
}
