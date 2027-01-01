// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

export const dictionaryName = 'ARUCO_MIP_36h12';
export const papers = {
  letter: [215.9, 279.4],
  a4: [210, 297],
  'xtool-omni-o1-mini': [121.92, 330.2],
  'xtool-omni-o1-large': [330.2, 419.1],
};
export const isPrintPlate = paper => paper.startsWith('xtool-');
const margin = 15;
const guard = 34;
const tagSize = 24;
const calibrationWarningMm = 1.2;
const calibrationLimitMm = 5;

class CalibrationError extends Error {
  constructor(message, errorMm = Infinity) {
    super(message);
    this.errorMm = errorMm;
  }
}

export class TargetNotFoundError extends CalibrationError {}

function paperLayout(paper, orientation) {
  const [pageWidth, pageHeight] = orientation === 'portrait' ? papers[paper] : [...papers[paper]].reverse();
  return { orientation, pageWidth, pageHeight, tileWidth: pageWidth - 2 * margin, tileHeight: pageHeight - 2 * margin };
}

export function makeBoard(paper, width, height) {
  if (!Object.hasOwn(papers, paper)) throw new Error('Choose a supported paper or plate.');
  if (isPrintPlate(paper)) {
    return boardForLayout(paper, { ...paperLayout(paper, 'landscape'), cols: 1, rows: 1 });
  }
  if (![width, height].every(value => Number.isFinite(value) && value >= 20)) {
    throw new Error('Enter an object width and height of at least 20 mm.');
  }
  const layouts = ['landscape', 'portrait'].map(orientation => {
    const layout = paperLayout(paper, orientation);
    const cols = Math.ceil((width + 2 * (guard + 5)) / layout.tileWidth);
    const rows = Math.ceil((height + 2 * (guard + 5)) / layout.tileHeight);
    return { ...layout, cols, rows };
  }).filter(({ cols, rows }) => cols <= 4 && rows <= 4);
  layouts.sort((a, b) => a.cols * a.rows - b.cols * b.rows);
  if (!layouts.length) throw new Error('The target supports up to four sheets across and four sheets down.');
  return boardForLayout(paper, layouts[0]);
}

function boardForLayout(paper, { orientation, pageWidth, pageHeight, tileWidth, tileHeight, cols, rows }) {
  const markers = [];
  const tiles = [];
  // Change the ID window with the paper and grid; the geometric check also rejects mixed layouts.
  const paperIndex = Object.keys(papers).indexOf(paper);
  const firstId = (Math.floor(paperIndex / 2) * 64 + (orientation === 'landscape' ? 32 : 0) +
    (paperIndex % 2) * 16 + (cols - 1) * 4 + rows - 1) * 7;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const tile = { row, col, markers: [] };
      tiles.push(tile);
      function add(x, y, corner) {
        const marker = { id: (firstId + markers.length) % 250, x: col * tileWidth + x, y: row * tileHeight + y, corner };
        markers.push(marker);
        tile.markers.push({ id: marker.id, x: margin + x, y: margin + y });
      }
      for (const f of [0.23, 0.77]) {
        const side = col === 0 && f < 0.5 ? 'L' : col === cols - 1 && f > 0.5 ? 'R' : '';
        const end = row === 0 && f < 0.5 ? 'T' : row === rows - 1 && f > 0.5 ? 'B' : '';
        if (row === 0) add(tileWidth * f, 17, side && `T${side}`);
        if (row === rows - 1) add(tileWidth * f, tileHeight - 17, side && `B${side}`);
        if (col === 0) add(17, tileHeight * f, end && `${end}L`);
        if (col === cols - 1) add(tileWidth - 17, tileHeight * f, end && `${end}R`);
      }
    }
  }
  return {
    paper, orientation, pageWidth, pageHeight, margin, tileWidth, tileHeight, cols, rows, tiles, markers, tagSize,
    scan: { x: guard, y: guard, width: cols * tileWidth - 2 * guard, height: rows * tileHeight - 2 * guard },
  };
}

export function project(matrix, [x, y]) {
  const [a, b, c, d, e, f, g, h] = matrix;
  const z = g * x + h * y + 1;
  return [(a * x + b * y + c) / z, (d * x + e * y + f) / z];
}

function normalized(points) {
  const center = [0, 1].map(axis => points.reduce((sum, p) => sum + p[axis], 0) / points.length);
  const scale = Math.SQRT2 / Math.sqrt(points.reduce((sum, p) =>
    sum + (p[0] - center[0]) ** 2 + (p[1] - center[1]) ** 2, 0) / points.length);
  return { center, scale, points: points.map(p => p.map((v, i) => (v - center[i]) * scale)) };
}

function fit(from, to) {
  const source = normalized(from);
  const target = normalized(to);
  const system = Array.from({ length: 8 }, () => Array(9).fill(0));
  // Normalized least squares keeps the small system well-conditioned for pixel/mm coordinates.
  for (let i = 0; i < from.length; i++) {
    const [x, y] = source.points[i];
    const [u, v] = target.points[i];
    for (const eq of [[x, y, 1, 0, 0, 0, -u*x, -u*y, u], [0, 0, 0, x, y, 1, -v*x, -v*y, v]]) {
      for (let j = 0; j < 8; j++) for (let k = 0; k < 9; k++) system[j][k] += eq[j] * eq[k];
    }
  }
  for (let j = 0; j < 8; j++) {
    let pivot = j;
    for (let k = j + 1; k < 8; k++) if (Math.abs(system[k][j]) > Math.abs(system[pivot][j])) pivot = k;
    [system[j], system[pivot]] = [system[pivot], system[j]];
    const divisor = system[j][j];
    if (!Number.isFinite(divisor) || Math.abs(divisor) < 1e-9) throw new CalibrationError('The detected markers do not define a usable plane.');
    system[j] = system[j].map(value => value / divisor);
    for (let k = 0; k < 8; k++) if (k !== j) {
      const factor = system[k][j];
      system[k] = system[k].map((value, l) => value - factor * system[j][l]);
    }
  }
  const matrix = system.map(row => row[8]);
  const [sx, sy] = source.center, [tx, ty] = target.center;
  return ([x, y]) => {
    const [u, v] = project(matrix, [(x-sx)*source.scale, (y-sy)*source.scale]);
    return [u/target.scale+tx, v/target.scale+ty];
  };
}

function detectedMarkers(detections) {
  if (!detections.length) {
    throw new TargetNotFoundError('No ArUco markers detected. Photograph the object on the printed calibration target, with the whole target in focus, all marker borders visible, and no glare. An object-only photo cannot be calibrated. The threshold slider only adjusts the object trace, not marker detection.');
  }
  const found = new Map();
  for (const detection of detections) {
    const corners = detection.corners;
    const previous = found.get(detection.id);
    if (previous) {
      const center = points => points.reduce(([x, y], p) => [x+p.x/4, y+p.y/4], [0, 0]);
      const diagonal = ([a, , c]) => Math.hypot(c.x-a.x, c.y-a.y);
      const [ax, ay] = center(previous), [bx, by] = center(corners);
      if (Math.hypot(ax-bx, ay-by) > Math.max(diagonal(previous), diagonal(corners)) / 5) {
        throw new CalibrationError('Duplicate target markers detected. Photograph only one assembled target.');
      }
      // Adaptive thresholding can detect the inner and outer edges of the same border.
      if (diagonal(previous) >= diagonal(corners)) continue;
    }
    found.set(detection.id, corners);
  }
  return found;
}

export function calibrate(board, detections) {
  return calibrateMarkers(board, detectedMarkers(detections), detections.length);
}

function calibrateMarkers(board, found, detectionCount) {
  const matched = board.markers.filter(marker => found.has(marker.id));
  if (!matched.length) {
    throw new CalibrationError(`Detected ${detectionCount} marker(s), but none match this target: ${board.paper.toUpperCase()}, ${board.orientation}, ${board.cols} across by ${board.rows} down. Photograph a complete MakerPanel calibration target.`);
  }
  if (matched.length < 6 || new Set(matched.map(marker => marker.corner).filter(Boolean)).size !== 4) {
    throw new CalibrationError(`Found ${matched.length} usable markers. Keep at least six markers visible, including one near each corner.`);
  }
  const pairs = matched.map(({ id, x, y }) => {
    const r = board.tagSize / 2;
    return {
      mm: [[x-r, y-r], [x+r, y-r], [x+r, y+r], [x-r, y+r]],
      pixels: found.get(id).map(({ x, y }) => [x + 0.5, y + 0.5]),
    };
  });
  const map = (items, from, to) => fit(items.flatMap(p => p[from]), items.flatMap(p => p[to]));
  const error = Math.max(...pairs.map((pair, i) => {
    const probe = map(pairs.filter((_, j) => j !== i), 'pixels', 'mm');
    return Math.sqrt(pair.pixels.reduce((sum, pixel, j) => {
      const [x, y] = probe(pixel);
      return sum + (x - pair.mm[j][0]) ** 2 + (y - pair.mm[j][1]) ** 2;
    }, 0) / 4);
  }));
  if (!Number.isFinite(error) || error > calibrationLimitMm + 1e-6) {
    const checks = board.cols * board.rows > 1
      ? 'Check tile alignment, paper flatness and print scale.'
      : 'Check paper flatness and print scale.';
    throw new CalibrationError(`Marker check failed (${Number.isFinite(error) ? `${error.toFixed(2)} mm; limit ${calibrationLimitMm} mm` : 'invalid geometry'}). ${checks} Sharp marker borders and low lens distortion matter even with an overhead photo.`, error);
  }
  const warning = error > calibrationWarningMm + 1e-6
    ? 'Approximate calibration: marker disagreement exceeds 1.2 mm. Check and correct the traced outline and dimensions with a ruler or calipers before continuing.'
    : '';
  return { toPixels: map(pairs, 'mm', 'pixels'), error, count: matched.length, warning };
}

export function detectBoard(detections) {
  const found = detectedMarkers(detections);
  const matches = [], failures = [];
  for (const paper of Object.keys(papers)) {
    for (const orientation of ['landscape', 'portrait']) {
      const layout = paperLayout(paper, orientation);
      for (let cols = 1; cols <= 4; cols++) {
        for (let rows = 1; rows <= 4; rows++) {
          const board = boardForLayout(paper, { ...layout, cols, rows });
          const visible = board.markers.filter(marker => found.has(marker.id));
          if (visible.length < 6 || new Set(visible.map(marker => marker.corner).filter(Boolean)).size !== 4) continue;
          // ID windows overlap, so a layout must also pass the geometric check.
          try {
            matches.push({ board, calibration: calibrateMarkers(board, found, detections.length) });
          } catch (error) {
            if (!(error instanceof CalibrationError)) throw error;
            failures.push({ count: visible.length, error });
          }
        }
      }
    }
  }
  if (matches.length > 1) {
    throw new CalibrationError('More than one target layout fits these markers. Photograph only one complete assembled target, with sharp marker borders and all markers visible.');
  }
  if (matches.length === 1) return matches[0];
  if (failures.length) {
    failures.sort((a, b) => b.count - a.count || a.error.errorMm - b.error.errorMm);
    throw failures[0].error;
  }
  throw new TargetNotFoundError('Could not identify a MakerPanel target. Keep at least six markers visible, including one near each corner, and photograph only one complete assembled target printed by this tool.');
}

export function rectify(image, scan, toPixels) {
  const scale = Math.min(4, 1600 / Math.max(scan.width, scan.height));
  const width = Math.floor(scan.width * scale);
  const height = Math.floor(scan.height * scale);
  const gray = new Uint8Array(width * height);
  function sample(x, y) {
    const pos = (y * image.width + x) * 4;
    return (image.data[pos] * 77 + image.data[pos + 1] * 150 + image.data[pos + 2] * 29) / 256;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [px, py] = toPixels([scan.x + (x + 0.5) / scale, scan.y + (y + 0.5) / scale]);
      const left = Math.floor(px - 0.5), top = Math.floor(py - 0.5);
      if (!(left >= 0 && top >= 0 && left + 1 < image.width && top + 1 < image.height)) {
        throw new Error('The usable area is clipped. Retake the photo with the whole target visible.');
      }
      const u = px - 0.5 - left, v = py - 0.5 - top;
      gray[y * width + x] = Math.round((1-v) * ((1-u)*sample(left, top) + u*sample(left+1, top))
        + v * ((1-u)*sample(left, top+1) + u*sample(left+1, top+1)));
    }
  }
  return { gray, width, height, scale };
}

function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / (dx*dx + dy*dy || 1)));
  return Math.hypot(p[0]-a[0]-t*dx, p[1]-a[1]-t*dy);
}

function simplify(points, tolerance) {
  const keep = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let max = tolerance, split = -1;
    for (let i = start + 1; i < end; i++) {
      const distance = distanceToSegment(points[i], points[start], points[end]);
      if (distance > max) [max, split] = [distance, i];
    }
    if (split !== -1) {
      keep.add(split);
      stack.push([start, split], [split, end]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

export function simplifyOutline(points, tolerance = 0.8) {
  if (!Number.isFinite(tolerance) || tolerance <= 0) throw new Error('Enter a positive outline tolerance in millimeters.');
  const result = simplify([...points, points[0]], tolerance).slice(0, -1);
  if (!validOutline(result)) throw new Error('This tolerance removes too much detail or crosses the outline. Use a smaller tolerance.');
  return result;
}

export function nearestOutlineEdge(points, point) {
  let index = 0, distance = Infinity;
  for (let i = 0; i < points.length; i++) {
    const next = distanceToSegment(point, points[i], points[(i+1) % points.length]);
    if (next < distance) [index, distance] = [i, next];
  }
  return index;
}

function shadowCutoff(gray, threshold, light) {
  const histogram = new Uint32Array(256);
  for (const value of gray) histogram[light ? 255-value : value]++;
  const counts = new Float64Array(257), sums = new Float64Array(257);
  for (let i = 0; i < 256; i++) {
    counts[i+1] = counts[i] + histogram[i];
    sums[i+1] = sums[i] + i*histogram[i];
  }
  let best = -Infinity, cutoff = light ? 255-threshold : threshold;
  const minimum = Math.max(2, gray.length * 0.001);
  // Three-class Otsu separates foreground, intermediate shadow and background tones.
  for (let first = 0; first < 254; first++) {
    const a = counts[first+1], sumA = sums[first+1];
    if (a < minimum) continue;
    for (let second = first+1; second < 255; second++) {
      const b = counts[second+1]-a, c = gray.length-counts[second+1];
      if (b < minimum || c < minimum) continue;
      const sumB = sums[second+1]-sumA, sumC = sums[256]-sums[second+1];
      const score = sumA**2/a + sumB**2/b + sumC**2/c;
      if (score > best) {
        best = score;
        cutoff = first;
      }
    }
  }
  if (Number.isFinite(best)) {
    let next = cutoff+1;
    while (!histogram[next] && next < 255) next++;
    cutoff = Math.min(light ? 255-threshold : threshold, Math.floor((cutoff+next)/2));
  }
  return light ? 255-cutoff : cutoff;
}

export function trace({ gray, width, height, scale }, threshold, light, seed,
  { tolerance, suppressShadows = false } = {}) {
  if (suppressShadows) threshold = shadowCutoff(gray, threshold, light);
  const seen = new Uint8Array(gray.length);
  const queue = new Int32Array(gray.length);
  let best;
  let largest = 0;
  let start = -1;
  const foreground = i => light ? gray[i] >= threshold : gray[i] <= threshold;
  for (let i = seed ?? 0; i < (seed == null ? gray.length : seed + 1); i++) {
    if (seen[i] || !foreground(i)) continue;
    let size = 1, touchesEdge = false;
    seen[i] = 1;
    queue[0] = i;
    for (let j = 0; j < size; j++) {
      const k = queue[j], x = k % width, y = Math.floor(k / width);
      if (x === 0 || x === width-1 || y === 0 || y === height-1) touchesEdge = true;
      for (const next of [x > 0 ? k-1 : -1, x < width-1 ? k+1 : -1, k-width, k+width]) {
        if (next < 0 || next >= gray.length || seen[next] || !foreground(next)) continue;
        seen[next] = 1;
        queue[size++] = next;
      }
    }
    if (!touchesEdge && size > largest) {
      start = i;
      for (let j = 0; j < size; j++) start = Math.min(start, queue[j]);
      best = queue.slice(0, size);
      largest = size;
    }
  }
  if (!best || largest < 100 * scale ** 2) {
    throw new Error('No complete object found inside the scan area. Adjust the threshold or contrast, or click inside the object to trace it.');
  }
  seen.fill(0);
  for (const pos of best) seen[pos] = 1;
  const origin = [start % width, Math.floor(start / width)];
  const [sx, sy] = origin;
  const outline = [origin];
  const dx = [1, 0, -1, 0], dy = [0, 1, 0, -1];
  let [x, y] = origin, dir = 0;
  // Walk grid edges with foreground on the right; interior holes are not part of the silhouette.
  do {
    x += dx[dir];
    y += dy[dir];
    outline.push([x, y]);
    const right = [y*width+x, y*width+x-1, (y-1)*width+x-1, (y-1)*width+x];
    const left = [(y-1)*width+x, y*width+x, y*width+x-1, (y-1)*width+x-1];
    dir = [(dir+3)%4, dir, (dir+1)%4].find(d => seen[right[d]] && !seen[left[d]]);
    if (dir == null || outline.length > largest * 4 + 1) throw new Error('The outline is ambiguous. Adjust the threshold or retake with better contrast.');
  } while (x !== sx || y !== sy || dir !== 0);
  return simplifyOutline(outline.slice(0, -1).map(p => p.map(v => v / scale)), tolerance);
}

export function bounds(points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function intersects(a, b, c, d) {
  const side = (p, q, r) => {
    const area = cross(p, q, r);
    return Math.abs(area) < 1e-8 ? 0 : Math.sign(area);
  };
  const on = (p, q, r) => r.every((v, i) => v >= Math.min(p[i], q[i])-1e-8 && v <= Math.max(p[i], q[i])+1e-8);
  const [c1, d1, a2, b2] = [side(a,b,c), side(a,b,d), side(c,d,a), side(c,d,b)];
  return c1 * d1 < 0 && a2 * b2 < 0 ||
    !c1 && on(a,b,c) || !d1 && on(a,b,d) || !a2 && on(c,d,a) || !b2 && on(c,d,b);
}

export function validOutline(points) {
  if (points.length < 3 || points.length > 1200) return false;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i+1) % points.length];
    if (Math.hypot(a[0]-b[0], a[1]-b[1]) < 0.01) return false;
    area += a[0]*b[1] - a[1]*b[0];
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      if (intersects(a, b, points[j], points[(j+1) % points.length])) return false;
    }
  }
  return Math.abs(area) > 20;
}

export function centeredOutline(points, mirror, turns) {
  const { minX, maxX, minY, maxY } = bounds(points);
  return points.map(([x, y]) => {
    x = (x - (minX + maxX) / 2) * (mirror ? -1 : 1);
    y = (minY + maxY) / 2 - y;
    for (let i = 0; i < turns; i++) [x, y] = [y, -x];
    return [x, y];
  });
}

export function pointInOutline(p, outline, edgeMargin = 0) {
  let inside = false;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i+1) % outline.length];
    if (distanceToSegment(p, a, b) < edgeMargin) return false;
    if ((a[1] > p[1]) !== (b[1] > p[1]) &&
        p[0] < (b[0]-a[0]) * (p[1]-a[1]) / (b[1]-a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function hasRoomForOpening(outline, margin) {
  const { minY, maxY } = bounds(outline);
  for (let y = minY + margin; y < maxY - margin; y += 2) {
    const hits = [];
    for (let i = 0; i < outline.length; i++) {
      const [ax, ay] = outline[i], [bx, by] = outline[(i+1) % outline.length];
      if ((ay > y) !== (by > y)) hits.push(ax + (bx-ax)*(y-ay)/(by-ay));
    }
    hits.sort((a, b) => a - b);
    for (let i = 0; i+1 < hits.length; i += 2) {
      for (let x = hits[i] + margin; x <= hits[i+1] - margin; x += 2) {
        if (pointInOutline([x, y], outline, margin)) return true;
      }
    }
  }
  return false;
}
