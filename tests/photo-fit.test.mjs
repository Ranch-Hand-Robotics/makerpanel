// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import { bounds, calibrate, centeredOutline, detectBoard, makeBoard, nearestOutlineEdge, papers, project, simplifyOutline, TargetNotFoundError, trace, validOutline } from '../docs/js/photo-fit-geometry.mjs';
import { photoExportParts, planFit, planPrint } from '../docs/js/photo-fit-scad.mjs';
import { createPhotoProject, outlineSvg, photoProjectBundle, photoSourceFiles, sharePanelUrl } from '../docs/js/photo-fit-project.mjs';

test('calibration chooses the fewest full-size sheets, preferring landscape on ties', () => {
  for (const paper of ['letter', 'a4']) {
    const wide = makeBoard(paper, 150, 60);
    assert.deepEqual([wide.cols, wide.rows, wide.orientation], [1, 1, 'landscape']);
    assert.ok(wide.scan.width >= 160 && wide.scan.height >= 70);
    const tall = makeBoard(paper, 60, 150);
    assert.deepEqual([tall.cols, tall.rows, tall.orientation], [1, 1, 'portrait']);
    assert.notDeepEqual(wide.markers.map(tag => tag.id), tall.markers.map(tag => tag.id));
    const tiled = makeBoard(paper, 300, 60);
    assert.deepEqual([tiled.cols, tiled.rows, tiled.orientation], [2, 1, 'landscape']);
    assert.equal(makeBoard(paper, 60, 60).orientation, 'landscape');
    assert.equal(makeBoard(paper, 245, 270).orientation, 'landscape');
    const tooWide = makeBoard(paper, 200, 60);
    assert.ok(tooWide.cols * tooWide.rows > 1);
    assert.throws(() => makeBoard(paper, 2000, 2000), /up to four sheets/);
  }
});

test('calibration fits a tiled target and rejects missing corners and severely shifted markers', () => {
  const board = makeBoard('letter', 250, 300);
  assert.throws(() => calibrate(board, []), /No ArUco markers detected.*object-only photo/);
  assert.throws(() => calibrate(board, [{ id: 999, corners: [] }]), /Detected 1 marker.*none match.*LETTER, portrait, 2 across by 2 down/);
  assert.deepEqual([board.cols, board.rows], [2, 2]);
  assert.equal(new Set(board.markers.map(({ id }) => id)).size, board.markers.length);
  const matrix = [2.65, 0.12, 75, -0.29, 2.65, 150, 0.0004, -0.0002];
  const tags = board.markers.map(({ x, y, id }) => ({
    id,
    corners: [[-12,-12], [12,-12], [12,12], [-12,12]].map(([a,b]) => {
      const [u,v] = project(matrix, [x+a,y+b]);
      return { x: u-0.5, y: v-0.5 };
    }),
  }));
  const calibration = calibrate(board, tags);
  const point = [244, 322];
  const expected = project(matrix, point);
  assert.ok(calibration.error < 1e-8);
  assert.ok(calibration.toPixels(point).every((v, i) => Math.abs(v-expected[i]) < 1e-8));
  const tag = tags[0];
  const [cx, cy] = ['x', 'y'].map(axis => tag.corners.reduce((sum, p) => sum + p[axis] / 4, 0));
  const inner = { ...tag, corners: tag.corners.map(({ x, y }) => ({ x: (x+cx)/2, y: (y+cy)/2 })) };
  assert.ok(calibrate(board, [inner, ...tags]).error < 1e-8);
  const repeated = { ...tag, corners: tag.corners.map(({ x, y }) => ({ x: x+100, y })) };
  assert.throws(() => calibrate(board, [...tags, repeated]), /Duplicate target markers/);
  assert.throws(() => calibrate(board, tags.filter((_, i) => board.markers[i].corner !== 'TL')), /near each corner/);
  tags[1].corners.forEach(corner => { corner.x += 10; });
  const approximate = calibrate(board, tags);
  assert.ok(approximate.error > 1.2 && approximate.error < 5);
  assert.match(approximate.warning, /Approximate calibration.*ruler or calipers/);
  tags[1].corners.forEach(corner => { corner.x += 20; });
  assert.throws(() => calibrate(board, tags), /Marker check failed/);
});

test('xTool Omni O1 targets fill one exact-size plate independently of object size', () => {
  const mini = makeBoard('xtool-omni-o1-mini');
  assert.deepEqual([mini.pageWidth, mini.pageHeight, mini.cols, mini.rows], [330.2, 121.92, 1, 1]);
  const large = makeBoard('xtool-omni-o1-large', 250, 200);
  assert.deepEqual([large.pageWidth, large.pageHeight, large.cols, large.rows], [419.1, 330.2, 1, 1]);
  for (const board of [mini, large]) {
    for (const [width, height] of [[20, 20], [2000, 2000], [NaN, 0], [60, 150]]) {
      assert.deepEqual(makeBoard(board.paper, width, height), board);
    }
    assert.equal(board.scan.width, board.pageWidth - 2 * (board.margin + board.scan.x));
    assert.equal(board.scan.height, board.pageHeight - 2 * (board.margin + board.scan.y));
    for (const { x, y } of board.tiles.flatMap(tile => tile.markers)) {
      const quietRadius = board.tagSize * 10 / 8 / 2;
      assert.ok(x - quietRadius >= 0 && x + quietRadius <= board.pageWidth);
      assert.ok(y - quietRadius >= 0 && y + quietRadius <= board.pageHeight);
    }
  }
});

test('overhead single-sheet photos warn above 1.2 mm, allow up to 5 mm and reject worse geometry', () => {
  const board = makeBoard('letter', 150, 60);
  const detections = shift => board.markers.map(({ id, x, y }, index) => ({
    id, corners: [[-12,-12], [12,-12], [12,12], [-12,12]].map(([a,b]) =>
      ({ x: 3*(x+a)-0.5 + (index === 1 ? shift : 0), y: 3*(y+b)-0.5 })),
  }));
  const good = calibrate(board, detections(3.6));
  assert.ok(Math.abs(good.error - 1.2) < 1e-6);
  assert.equal(good.warning, '');
  const approximate = calibrate(board, detections(3.61));
  assert.ok(approximate.error > 1.2);
  assert.match(approximate.warning, /Approximate calibration/);
  const limit = calibrate(board, detections(15));
  assert.ok(Math.abs(limit.error - 5) < 1e-6);
  assert.match(limit.warning, /Approximate calibration/);
  assert.throws(() => calibrate(board, detections(15.01)), error => {
    assert.match(error.message, /Marker check failed.*limit 5 mm/);
    assert.doesNotMatch(error.message, /tile alignment/);
    return true;
  });
});

test('markers identify every paper, orientation and grid without print settings, including six-marker photos', () => {
  const matrix = [2.65, 0.12, 75, -0.29, 2.65, 150, 0.0004, -0.0002];
  for (const paper of Object.keys(papers)) {
    for (const orientation of ['landscape', 'portrait']) {
      if (paper.startsWith('xtool-') && orientation !== 'landscape') continue;
      const [width, height] = orientation === 'portrait' ? papers[paper] : [...papers[paper]].reverse();
      for (let cols = 1; cols <= 4; cols++) {
        for (let rows = 1; rows <= 4; rows++) {
          if (paper.startsWith('xtool-') && (cols !== 1 || rows !== 1)) continue;
          // Fill this layout to ensure printing chooses its intended orientation.
          const objectWidth = cols*(width-30)-79, objectHeight = rows*(height-30)-79;
          if (!paper.startsWith('xtool-') && (objectWidth < 20 || objectHeight < 20)) continue;
          const board = makeBoard(paper, objectWidth, objectHeight);
          const corners = [...new Map(board.markers.filter(marker => marker.corner).map(marker => [marker.corner, marker])).values()];
          const six = [...corners, ...board.markers.filter(marker => !corners.includes(marker)).slice(0, 2)];
          for (const visible of [board.markers, six]) {
            const detections = visible.map(({ id, x, y }) => ({
              id, corners: [[-12,-12], [12,-12], [12,12], [-12,12]].map(([a,b]) => {
                const [u, v] = project(matrix, [x+a, y+b]);
                return { x: u-0.5, y: v-0.5 };
              }),
            }));
            const detected = detectBoard(detections);
            assert.deepEqual([detected.board.paper, detected.board.orientation, detected.board.cols, detected.board.rows],
              [paper, orientation, cols, rows]);
            assert.deepEqual(detected.board.scan, board.scan);
            assert.equal(detected.calibration.count, visible.length);
            const point = [board.scan.x+12, board.scan.y+20], expected = project(matrix, point);
            assert.ok(detected.calibration.toPixels(point).every((value, i) => Math.abs(value-expected[i]) < 1e-7));
          }
        }
      }
    }
  }
});

test('automatic target detection preserves warnings and rejects incomplete, duplicate, distorted and ambiguous targets', () => {
  const board = makeBoard('letter', 150, 60);
  const tags = (target, offset = 0, shift = 0) => target.markers.map(({ id, x, y }, index) => ({
    id, corners: [[-12,-12], [12,-12], [12,12], [-12,12]].map(([a,b]) =>
      ({ x: 3*(x+a)-0.5+offset+(index === 1 ? shift : 0), y: 3*(y+b)-0.5 })),
  }));
  assert.throws(() => detectBoard([]), TargetNotFoundError);
  assert.throws(() => detectBoard(tags(board).slice(0, 5)), TargetNotFoundError);
  assert.throws(() => detectBoard([{ id: 999, corners: [] }]), /identify a MakerPanel target/);
  assert.match(detectBoard(tags(board, 0, 3.61)).calibration.warning, /Approximate calibration/);
  assert.throws(() => detectBoard(tags(board, 0, 15.01)), /Marker check failed.*limit 5 mm/);
  const duplicate = tags(board, 500)[0];
  assert.throws(() => detectBoard([...tags(board), duplicate]), /Duplicate target markers/);
  const other = makeBoard('a4', 281, 188);
  assert.throws(() => detectBoard([...tags(board), ...tags(other, 3000)]), /More than one target layout.*only one/);
  for (const detections of [tags(board, 0, 15.01), [...tags(board), duplicate], [...tags(board), ...tags(other, 3000)]]) {
    assert.throws(() => detectBoard(detections), error => !(error instanceof TargetNotFoundError),
      'Invalid calibration, duplicate targets and ambiguous layouts must not become retryable missing-target failures.');
  }
});

test('trace preserves the outside of a concave silhouette and supports picking a smaller object', () => {
  const width = 100, height = 85, scale = 2;
  const gray = new Uint8Array(width*height).fill(240);
  const box = (x, y, w, h, shade) => {
    for (let row = y; row < y+h; row++) gray.fill(shade, row*width+x, row*width+x+w);
  };
  box(4, 10, 48, 40, 20);
  box(35, 10, 17, 14, 240); // Concave notch at the top-right.
  box(9, 30, 11, 10, 240); // Interior hole deliberately ignored.
  box(67, 47, 28, 24, 20);
  const image = { gray, width, height, scale };
  const outer = trace(image, 128, false);
  assert.ok(validOutline(outer));
  assert.equal(outer.length, 6);
  assert.deepEqual(bounds(outer), { minX: 2, maxX: 26, minY: 5, maxY: 25 });
  assert.deepEqual(bounds(trace(image, 128, false, 58*width+77)), { minX: 33.5, maxX: 47.5, minY: 23.5, maxY: 35.5 });
  assert.throws(() => trace(image, 128, true), /No complete object/);
  assert.deepEqual(trace({ ...image, gray: gray.map(v => 255-v) }, 128, true), outer);
});

test('outline simplification reduces noisy points within the requested millimeter tolerance', () => {
  const noisy = Array.from({ length: 101 }, (_, x) => [x, x === 0 || x === 100 ? 0 : x % 2 ? 0.3 : -0.3]);
  noisy.push([100, 40], [0, 40]);
  const reduced = simplifyOutline(noisy);
  assert.deepEqual(reduced, [[0, 0], [100, 0], [100, 40], [0, 40]]);
  assert.ok(simplifyOutline(noisy, 0.1).length > 80);
  assert.ok(validOutline(reduced));
  assert.equal(noisy.length, 103, 'Simplification must not mutate the undo snapshot');
  for (const tolerance of [0, -1, NaN, Infinity]) {
    assert.throws(() => simplifyOutline(noisy, tolerance), /positive outline tolerance/);
  }
  assert.throws(() => simplifyOutline(noisy, 1000), /removes too much detail/);
  assert.equal(nearestOutlineEdge(reduced, [-2, 20]), 3, 'Insertion must include the closing edge');
  assert.equal(nearestOutlineEdge(reduced, [40, -2]), 0);
});

test('shadow suppression excludes an attached midtone shadow without changing object size or polarity', () => {
  const width = 120, height = 90, scale = 2;
  const gray = Uint8Array.from({ length: width*height }, (_, i) => 230 + i % 5);
  for (let y = 20; y < 60; y++) {
    for (let x = 20; x < 104; x++) gray[y*width+x] = x < 80 ? 20 + x % 5 : 80 + x % 15;
  }
  const expected = { minX: 10, maxX: 40, minY: 10, maxY: 30 };
  for (const light of [false, true]) {
    const image = { gray: light ? gray.map(value => 255-value) : gray, width, height, scale };
    const threshold = light ? 120 : 135;
    assert.equal(bounds(trace(image, threshold, light)).maxX, 52, 'The regression fixture must include the shadow without suppression');
    for (const seed of [undefined, 30*width+30]) {
      const outline = trace(image, threshold, light, seed, { suppressShadows: true });
      assert.deepEqual(bounds(outline), expected);
      assert.ok(validOutline(outline));
    }
    assert.throws(() => trace(image, threshold, light, 30*width+90, { suppressShadows: true }), /No complete object/);
  }
  const binary = { gray: gray.map(value => value < 60 ? 20 : 240), width, height, scale };
  assert.deepEqual(trace(binary, 135, false, undefined, { suppressShadows: true }), trace(binary, 135, false));
});

test('automatic tracing reduces pixel noise without shifting dimensions beyond the chosen tolerance', () => {
  const width = 200, height = 120, scale = 4;
  const gray = new Uint8Array(width*height).fill(240);
  for (let x = 20; x < 180; x++) {
    for (let y = 30 + (x % 2 ? -1 : 1); y < 100; y++) gray[y*width+x] = 20;
  }
  const image = { gray, width, height, scale };
  const detailed = trace(image, 135, false, undefined, { tolerance: 0.1 });
  const automatic = trace(image, 135, false);
  assert.ok(detailed.length > 100, 'The fixture must reproduce excessive points along a noisy edge');
  assert.ok(automatic.length <= 8 && automatic.length < detailed.length/10);
  const before = bounds(detailed), after = bounds(automatic);
  for (const key of Object.keys(before)) assert.ok(Math.abs(before[key]-after[key]) <= 0.8, `${key} must remain within tolerance`);
  assert.ok(validOutline(automatic));
});

test('photo projects retain SVG millimeter scale and asymmetry without embedding the photograph', async () => {
  const shape = [[-75,30], [65,30], [65,10], [75,10], [75,-30], [-75,-30]];
  const project = createPhotoProject(shape);
  const svg = outlineSvg(shape);
  assert.match(svg, /width="150mm" height="60mm" viewBox="0 0 150 60"/);
  assert.match(svg, /points="0,0 140,0 140,20 150,20 150,60 0,60"/);
  const bundle = await photoProjectBundle(project, async name => `contents of ${name}`);
  assert.equal(new TextDecoder().decode(Uint8Array.from(atob(bundle.files['/workspace/traced-object.svg']), char => char.charCodeAt(0))), svg);
  assert.ok(!JSON.stringify(project).includes('data:image'));
  await assert.rejects(photoProjectBundle({ ...project, outline: [[0, 0], [1, null], [2, 0]] }, async () => ''), /invalid/);
  await assert.rejects(photoProjectBundle({ ...project, version: 2 }, async () => ''), /invalid/);
});

test('sharing opens the issue template with exact settings, leaving device fields to GitHub', () => {
  const configuration = { object_thickness: 12, upper_lip: 2.5, horizontalPitch: 40, verticalUnits: 3, fit_clearance: 0.6 };
  const url = new URL(sharePanelUrl(configuration));
  assert.equal(url.origin, 'https://github.com');
  assert.equal(url.pathname, '/ranch-hand-robotics/makerpanel_contrib/issues/new');
  assert.equal(url.searchParams.get('template'), 'submit-panel.yml');
  assert.equal(url.searchParams.has('device_name'), false);
  assert.equal(url.searchParams.has('purchase_url'), false);
  assert.deepEqual(JSON.parse(url.searchParams.get('settings')), configuration);
});

test('editable photo sources store current defaults, preserve SVG and dependencies, and reject unsaved settings', async () => {
  const project = createPhotoProject([[-75,30], [65,30], [65,10], [75,10], [75,-30], [-75,-30]]);
  const bundle = await photoProjectBundle(project, async name => `contents of ${name}`);
  const original = bundle.files[bundle.input];
  const configuration = { object_thickness: 11.2, upper_lip: 3.1, lip_thickness: 1.8,
    fit_clearance: 0.8, show_object: true, rotation: 90, mirror_outline: true,
    part: 'bottom', horizontalPitch: 40, verticalUnits: 5, top_mount_only: true,
    tilt_angle: 5, assembly_gap: 4, print_bed_width: 320, print_bed_depth: 280, splice_clearance: 0.2 };
  const files = photoSourceFiles(bundle, configuration);
  for (const [name, value] of Object.entries(configuration)) {
    const assignment = files['photo-fit.scad'].match(new RegExp(`^${name}\\s*=\\s*([^;]+);`, 'm'));
    assert.ok(assignment, `Save ${name} directly in the editable source`);
    assert.deepEqual(JSON.parse(assignment[1]), value);
  }
  assert.match(files['photo-fit.scad'], /object_thickness = 11\.2; \/\/ \[1:0\.1:53\.8\]/);
  assert.equal(files['traced-object.svg'], outlineSvg(project.outline));
  assert.equal(bundle.files[bundle.input], original, 'Downloads must not change the browser reset defaults');
  for (const name of ['photo-fit-clamshell.scad', 'photo-fit-tiles.scad', 'makerpanel/common.scad',
    'makerpanel/panel.scad', 'makerpanel/rails.scad', 'makerpanel/joints.scad']) {
    assert.equal(files[name], `contents of ${name}`);
  }
  assert.throws(() => photoSourceFiles(bundle, { unknown_parameter: 1 }), /Cannot save.*unknown_parameter/);
  assert.throws(() => photoSourceFiles(bundle, { object_thickness: NaN }), /Invalid numeric/);
  assert.throws(() => photoSourceFiles({ ...bundle, files: {
    ...bundle.files, [bundle.input]: btoa('object_thickness = 8;\nobject_thickness = 9;'),
  } }, { object_thickness: 12 }), /more than one assignment/);
});

test('print-bed plans leave fitting parts unchanged and reserve room for each integral tongue', () => {
  const shape = [[-76.625,-30], [76.625,-30], [76.625,30], [-76.625,30]];
  const values = { horizontalPitch: 35, verticalUnits: 2, object_thickness: 8,
    fit_clearance: 0.6, upper_lip: 2.5, tilt_angle: 0, top_mount_only: false };
  const selection = ['makerpanel', 'bottom'].map(token => ({ token, format: 'stl' }));
  assert.deepEqual(photoExportParts(selection, shape, values), selection);
  const exact = { ...values, verticalUnits: 3, print_bed_width: 35*5.08, print_bed_depth: 3*44.45 };
  assert.deepEqual(photoExportParts(selection, shape, exact), selection, 'A part exactly equal to the bed must stay whole');
  const narrower = { ...exact, print_bed_width: exact.print_bed_width - 0.001 };
  assert.equal(planPrint(shape, narrower).makerpanel.columns, 2);
  const smaller = { ...values, verticalUnits: 3, print_bed_width: 100, print_bed_depth: 80 };
  const parts = photoExportParts(selection, shape, smaller);
  assert.deepEqual(parts.map(part => part.token), ['makerpanel_0x0', 'makerpanel_0x1',
    'makerpanel_1x0', 'makerpanel_1x1', 'bottom_0x0', 'bottom_1x0']);
  assert.ok(parts.every(part => part.optional && part.maxSize[0] === 100 && part.maxSize[1] === 80));
  for (const overrides of [{ print_bed_width: 0 }, { print_bed_depth: NaN }, { print_bed_width: 49 },
    { splice_clearance: -0.1 }, { splice_clearance: 0.36 }]) {
    assert.throws(() => planPrint(shape, { ...values, ...overrides }), /print bed/);
  }
});
test('extra seam pads are included in print grids and require enough rail and boss clearance', () => {
  const shape = [[-76.625,-30], [76.625,-30], [76.625,30], [-76.625,30]];
  const values = { horizontalPitch: 35, verticalUnits: 2, object_thickness: 8,
    fit_clearance: 0.6, upper_lip: 2.5, tilt_angle: 0, top_mount_only: false,
    print_bed_width: 100, print_bed_depth: 80 };
  assert.throws(() => planPrint(shape, values), /at least 35 HP and 2\.5 U/);
  const normal = planPrint(shape, { ...values, verticalUnits: 2.5 });
  assert.ok(Math.abs(normal.bottom.bounds[3] - 39.6) < 1e-8, 'Include the added end pads in the rear footprint');
  assert.throws(() => planPrint(shape, { ...values, top_mount_only: true }), /at least 37 HP/);
  const above = planPrint(shape, { ...values, horizontalPitch: 37, top_mount_only: true });
  assert.ok(Math.abs(above.bottom.bounds[2] - 88.225) < 1e-8, 'Include added side pads in the rear footprint');
});
test('above-only fit planner accounts for recessed fasteners, thickness and tilt', () => {
  const shape = [[-75,-30], [75,-30], [75,30], [-75,30]];
  const options = { widthHP: 40, heightU: 3, thickness: 18, clearance: 0.6, lip: 2.5, above: true };
  assert.ok(Math.abs(planFit(shape, options).depth - 23.2) < 1e-8);
  assert.ok(Math.abs(planFit(shape, { ...options, thickness: 1 }).depth - 13.3) < 1e-8,
    'Thin objects must still allow 6 mm blind pilots and a 1.2 mm closed roof above the retainer');
  assert.ok(Math.abs(planFit(shape, { ...options, thickness: 8 }).depth - 13.3) < 1e-8);
  assert.ok(Math.abs(planFit(shape, { ...options, lipThickness: 3 }).depth - 24.2) < 1e-8);
  assert.throws(() => planFit(shape, { ...options, lipThickness: 1 }), /lip thickness/);
  assert.equal(planFit(shape, { ...options, thickness: 53.8 }).error, undefined);
  assert.match(planFit(shape, { ...options, thickness: 55 }).error, /60 mm/);
  const tilted = planFit(shape, { ...options, tilt: 25 });
  assert.equal(tilted.error, undefined);
  assert.ok(tilted.depth > planFit(shape, options).depth);
  assert.match(planFit(shape, { ...options, thickness: 40, tilt: 25 }).error, /60 mm/);
});

test('fit planner rounds up to whole HP and half-U steps around the photo-fit shell, retainer and rails', () => {
  const shape = centeredOutline([[0,0], [80,0], [80,50], [0,50]], true, 1);
  const options = { widthHP: 8, heightU: 2, thickness: 12, clearance: 0.6, lip: 2.5 };
  const undersized = planFit(shape, options);
  assert.deepEqual([undersized.minHP, undersized.minU, undersized.width, undersized.height], [15, 2.5, 50, 80]);
  assert.match(undersized.error, /keep the shell, screws and rails clear/);
  const fits = { ...options, widthHP: 15, heightU: 2.5 };
  const fit = planFit(shape, fits);
  assert.equal(fit.error, undefined);
  assert.equal(fit.panelHeight, 111.125);
  assert.match(planFit(shape, { ...fits, thickness: 55 }).error, /60 mm/);
  const tall = centeredOutline([[0,0], [100,0], [100,260], [0,260]], false, 0);
  assert.match(planFit(tall, { ...fits, widthHP: 40, heightU: 8, tilt: 25 }).error, /60 mm/);
  assert.throws(() => planFit([[0,0], [10,10], [0,10], [10,0]], fits), /without crossings/);
});

test('a 153.25 by 60 mm trace fits 35HP/2U with real retainer and rail clearances', () => {
  const shape = [[-76.625,-30], [76.625,-30], [76.625,30], [-76.625,30]];
  const options = { widthHP: 35, heightU: 2, thickness: 8, clearance: 0.6, lip: 2.5 };
  const normal = planFit(shape, options);
  assert.equal(normal.error, undefined);
  assert.deepEqual([normal.minHP, normal.minU], [35, 2]);
  assert.match(planFit(shape, { ...options, widthHP: 34 }).error, /at least 35 HP/);
  assert.match(planFit(shape, { ...options, heightU: 1 }).error, /2 U/);
  const above = planFit(shape, { ...options, above: true });
  assert.equal(above.error, undefined);
  assert.deepEqual([above.minHP, above.minU], [34, 2]);
  assert.match(planFit(shape, { ...options, tilt: 18 }).error, /2\.5 U/,
    'Tilting the shell still needs enough space between the rails');
});
