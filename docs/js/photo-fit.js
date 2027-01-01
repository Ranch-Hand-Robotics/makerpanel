// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import { bounds, centeredOutline, detectBoard, dictionaryName, isPrintPlate, makeBoard, nearestOutlineEdge, rectify, simplifyOutline, TargetNotFoundError, trace, validOutline } from './photo-fit-geometry.mjs';
import { createPhotoProject, photoProjectKey } from './photo-fit-project.mjs';

const $ = id => document.getElementById(`photo-${id}`);
const number = id => $(id).valueAsNumber;
const svg = (name, attributes, parent) => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (parent) parent.append(element);
  return element;
};
const overlay = $('overlay');
let board, scan, points, dragging, seed, projectId, imageUrl;
let photoVersion = 0;
let phase = 1;
let selected, addingPoint = false;
const history = [];

function selectPhase(next) {
  if (next === 3 && $('stage-3').disabled) return;
  if (next === 3 && !projectId) {
    try {
      const project = createPhotoProject(centeredOutline(points, false, 0));
      const id = crypto.randomUUID();
      sessionStorage.setItem(photoProjectKey(id), JSON.stringify(project));
      projectId = id;
      const url = new URL('customizer.html', location.href);
      url.searchParams.set('photo', id);
      url.searchParams.set('embedded', '1');
      $('customizer').src = url.href;
    } catch (error) {
      $('outline-status').textContent = `Could not open the customizer: ${error.message}`;
      return;
    }
  }
  phase = next;
  for (const step of [1, 2, 3]) {
    $(`phase-${step}`).hidden = step !== phase;
    $(`stage-${step}`).setAttribute('aria-selected', String(step === phase));
    $(`stage-${step}`).tabIndex = step === phase ? 0 : -1;
    if (step === phase) $(`stage-${step}`).setAttribute('aria-current', 'step');
    else $(`stage-${step}`).removeAttribute('aria-current');
  }
  $(`stage-${phase}`).focus();
}

function updateDesign() {
  const ready = Boolean(points && validOutline(points) && $('confirm').checked);
  $('stage-3').disabled = $('next-2').disabled = !ready;
  if (projectId) {
    sessionStorage.removeItem(photoProjectKey(projectId));
    projectId = undefined;
    $('customizer').removeAttribute('src');
  }
  if (!ready && phase === 3) selectPhase(2);
}

function updateTarget() {
  const plate = isPrintPlate($('paper').value);
  $('width').disabled = $('height').disabled = plate;
  $('width').closest('label').hidden = $('height').closest('label').hidden = plate;
  const action = plate ? 'Download Calibration Plate' : 'Print Calibration Target';
  $('open-target').textContent = $('target-title').textContent = action;
  $('stage-1').querySelector('strong').textContent = `1. ${action}`;
  $('target-help').textContent = plate
    ? 'The target fills one plate at its exact outer dimensions. Markers and the usable scan area are inset from the edges; object size does not change the target.'
    : 'The tool adds room for the markers and defaults to landscape, switching to portrait only when it uses fewer sheets, and tiling if needed. A 150 × 60 mm object fits on one landscape Letter or A4 sheet.';
  try {
    board = makeBoard($('paper').value, number('width'), number('height'));
    $('target-status').textContent = `${board.cols * board.rows} sheet(s), ${board.cols} across by ${board.rows} down, ${board.orientation}. ` +
      `Usable scan area: ${Math.floor(board.scan.width)} × ${Math.floor(board.scan.height)} mm.`;
  } catch (error) {
    board = undefined;
    $('target-status').textContent = error.message;
  }
  $('target-summary').textContent = (plate && board
    ? `${board.pageWidth} × ${board.pageHeight} mm plate. `
    : `${number('width')} × ${number('height')} mm object. `) + $('target-status').textContent;
  $('print').disabled = !board;
  $('download-target').disabled = $('download-sparse').disabled = !board;
}

function targetSheets(sparse = false, printing = false) {
  const dictionary = new window.AR.Dictionary(dictionaryName);
  const sheets = [];
  const { margin: m, tileWidth: w, tileHeight: h, pageWidth, pageHeight } = board;
  for (const tile of board.tiles) {
    // Paper prints leave 1 mm for print-engine rounding; plates retain their absolute dimensions.
    const width = pageWidth - (printing && !isPrintPlate(board.paper) ? 1 : 0);
    const height = pageHeight - (printing && !isPrintPlate(board.paper) ? 1 : 0);
    const sheet = svg('svg', {
      class: 'photo-fit-sheet', width: `${width}mm`, height: `${height}mm`,
      viewBox: `0 0 ${width} ${height}`,
    });
    sheets.push(sheet);
    if (!sparse && !isPrintPlate(board.paper)) svg('rect', { width, height, fill: '#fff' }, sheet);
    const line = (x1, y1, x2, y2, attributes = {}) => svg('line',
      { x1, y1, x2, y2, stroke: '#000', 'stroke-width': 0.25, ...attributes }, sheet);
    const text = (x, y, value, attributes = {}) => {
      svg('text', { x, y, fill: '#000', 'font-family': 'sans-serif', 'font-size': 2.8, ...attributes }, sheet).textContent = value;
    };
    const label = `MakerPanel ${board.paper.toUpperCase()} ${board.orientation} | sheet ${tile.col+1}/${board.cols} across, ${tile.row+1}/${board.rows} down`;
    const size = isPrintPlate(board.paper)
      ? `${pageWidth} x ${pageHeight} mm plate`
      : `${number('width')} x ${number('height')} mm object`;
    text(m, 7, `${label} | ${size} | Print at 100%`);
    text(m, m+h+8, 'Match corner ticks. Trim only dashed internal left/top edges.');
    for (const y of [m, m+h]) for (const x of [m, m+w]) {
      line(x + (x === m ? -5 : 2), y, x + (x === m ? -1 : 6), y);
      line(x, y + (y === m ? -4 : 1), x, y + (y === m ? -1 : 5));
    }
    if (tile.col) line(m, m, m, m+h, { 'stroke-dasharray': '1 1', 'stroke-width': 0.15 });
    if (tile.row) line(m, m, m+w, m, { 'stroke-dasharray': '1 1', 'stroke-width': 0.15 });
    const startX = Math.min(m + 26, pageWidth - 105), startY = Math.min(m + 26, pageHeight - 105);
    line(startX, 11, startX+100, 11);
    line(11, startY, 11, startY+100);
    for (const offset of [0, 100]) {
      line(startX+offset, 9.5, startX+offset, 12.5);
      line(9.5, startY+offset, 12.5, startY+offset);
    }
    text(startX+50, 9, '100 mm', { 'text-anchor': 'middle' });
    text(8, startY+50, '100 mm', { transform: `rotate(-90 8 ${startY+50})` });
    for (const marker of tile.markers) {
      const image = new DOMParser().parseFromString(dictionary.generateSVG(marker.id), 'image/svg+xml').documentElement;
      if (sparse) {
        const whites = [...image.querySelectorAll('rect[fill="white"]')].slice(1);
        const holes = whites.map(cell => {
          const x = Number(cell.getAttribute('x')), y = Number(cell.getAttribute('y'));
          return `M${x} ${y}h1v1h-1Z`;
        }).join('');
        image.replaceChildren();
        svg('path', { d: `M1 1h8v8H1Z${holes}`, fill: '#000', 'fill-rule': 'evenodd' }, image);
      }
      const total = board.tagSize * 10 / 8; // Quiet zone surrounds the 8-cell black square.
      for (const [key, value] of Object.entries({
        x: marker.x-total/2, y: marker.y-total/2, width: total, height: total,
      })) image.setAttribute(key, value);
      sheet.append(image);
    }
  }
  return sheets;
}

async function downloadTarget(sparse = false) {
  try {
    if (!board) throw new Error('Enter a valid object size before downloading a target.');
    const sheets = targetSheets(sparse);
    const name = `makerpanel-target-${board.paper}${sparse ? '-sparse' : ''}`;
    const serialize = sheet => new XMLSerializer().serializeToString(sheet);
    let blob, filename;
    if (sheets.length === 1) {
      blob = new Blob([serialize(sheets[0])], { type: 'image/svg+xml' });
      filename = `${name}.svg`;
    } else {
      const zip = new window.JSZip();
      sheets.forEach((sheet, index) => {
        const { col, row } = board.tiles[index];
        zip.file(`${name}-${col+1}-${row+1}.svg`, serialize(sheet));
      });
      blob = await zip.generateAsync({ type: 'blob' });
      filename = `${name}.zip`;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('download-status').textContent = `Downloaded ${filename}. Keep the original size and check the 100 mm bars.`;
  } catch (error) {
    $('download-status').textContent = `Could not download the target: ${error.message}`;
  }
}

function printTarget() {
  document.querySelector('.photo-fit-print')?.remove();
  const root = document.createElement('div');
  root.className = 'photo-fit-print';
  const style = document.createElement('style');
  style.textContent = `@page { size: ${board.pageWidth}mm ${board.pageHeight}mm; margin: 0; }`;
  root.append(style, ...targetSheets(false, true));
  document.body.append(root);
  const cleanup = () => root.remove();
  window.addEventListener('afterprint', cleanup, { once: true });
  const dialogOpen = $('target-dialog').open;
  if (dialogOpen) $('target-dialog').close();
  window.print();
  if (dialogOpen) $('target-dialog').showModal();
}

function clearCapture() {
  scan = points = seed = undefined;
  dragging = selected = undefined;
  history.length = 0;
  addingPoint = false;
  $('matching-target').textContent = 'Target layout is detected automatically from the markers.';
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = undefined;
  $('original').removeAttribute('src');
  $('original').hidden = true;
  overlay.replaceChildren();
  $('trace-tools').hidden = true;
  $('confirm').disabled = true;
  $('confirm').checked = false;
  updateEditor();
  updateDesign();
}

const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

function detectTarget(canvas, data) {
  const longest = Math.max(canvas.width, canvas.height);
  let failure;
  for (const size of new Set([longest, 1200, 800])) {
    if (size > longest) continue;
    let sample = data;
    if (size < longest) {
      const reduced = document.createElement('canvas');
      reduced.width = Math.round(canvas.width * size / longest);
      reduced.height = Math.round(canvas.height * size / longest);
      const context = reduced.getContext('2d', { willReadFrequently: true });
      context.drawImage(canvas, 0, 0, reduced.width, reduced.height);
      sample = context.getImageData(0, 0, reduced.width, reduced.height);
    }
    try {
      const detector = new window.AR.Detector({ dictionaryName, maxHammingDistance: 2 });
      const result = detectBoard(detector.detect(sample));
      const toPixels = result.calibration.toPixels;
      // Calibration uses pixel-center coordinates; retain the higher-resolution tracing image.
      result.calibration.toPixels = point => {
        const [x, y] = toPixels(point);
        return [x * canvas.width / sample.width, y * canvas.height / sample.height];
      };
      return result;
    } catch (error) {
      if (!(error instanceof TargetNotFoundError)) throw error;
      failure ??= error;
    }
  }
  throw failure;
}

async function loadPhoto(event) {
  const version = ++photoVersion;
  clearCapture();
  const file = event.target.files[0];
  $('filename').textContent = file?.name || 'No file chosen';
  if (!file) {
    $('capture-status').textContent = 'Choose a photo of a printed target to begin.';
    return;
  }
  if (!['image/png', 'image/jpeg'].includes(file.type.toLowerCase()) &&
      !(file.type === '' && /\.(png|jpe?g)$/i.test(file.name))) {
    $('capture-status').textContent = 'Choose a PNG or JPG photo. HEIC is not supported; export or convert it to PNG or JPG first.';
    return;
  }
  $('capture-status').textContent = 'Reading the ArUco markers and correcting perspective…';
  const url = URL.createObjectURL(file);
  imageUrl = url;
  $('original').src = url;
  $('original').hidden = false;
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    await paint();
    if (version !== photoVersion) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 2200 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = context.getImageData(0, 0, canvas.width, canvas.height);
    const { board: detectedBoard, calibration } = detectTarget(canvas, data);
    $('matching-target').textContent = `Detected target: ${detectedBoard.paper.toUpperCase()}, ${detectedBoard.orientation}, ${detectedBoard.cols} across by ${detectedBoard.rows} down.`;
    scan = rectify(data, detectedBoard.scan, calibration.toPixels);
    const display = $('rectified');
    display.width = scan.width;
    display.height = scan.height;
    const output = new ImageData(scan.width, scan.height);
    for (let i = 0; i < scan.gray.length; i++) {
      output.data.fill(scan.gray[i], 4*i, 4*i+3);
      output.data[4*i+3] = 255;
    }
    display.getContext('2d').putImageData(output, 0, 0);
    overlay.setAttribute('viewBox', `0 0 ${scan.width / scan.scale} ${scan.height / scan.scale}`);
    $('capture-status').textContent = `${calibration.count} markers. Worst held-out marker check: ${calibration.error.toFixed(2)} mm. ` +
      'This checks the target, not the object dimensions.' +
      (calibration.warning ? ` Warning: ${calibration.warning}` : '');
    $('trace-tools').hidden = false;
    $('original').hidden = true;
    retrace();
  } catch (error) {
    if (version !== photoVersion) return;
    $('capture-status').textContent = error.name === 'EncodingError'
      ? 'The browser could not open this photo. Save or convert it to JPEG or PNG and try again.'
      : error.message;
  }
}

function retrace() {
  if (!scan) return;
  rememberOutline();
  try {
    points = trace(scan, number('threshold'), $('polarity').value === 'light', seed,
      { suppressShadows: $('shadows').checked });
    if (!validOutline(points)) throw new Error('The trace crosses itself or is too noisy. Adjust the threshold or improve lighting.');
    selected = undefined;
    addingPoint = false;
    renderOutline();
    drawOutline();
  } catch (error) {
    points = undefined;
    selected = undefined;
    addingPoint = false;
    overlay.replaceChildren();
    $('outline-status').textContent = error.message;
    $('confirm').disabled = true;
    $('confirm').checked = false;
    updateEditor();
    updateDesign();
  }
}

function rememberOutline() {
  if (!points) return;
  history.push(points.map(point => [...point]));
  if (history.length > 50) history.shift();
}

function updateEditor() {
  $('undo').disabled = !history.length;
  $('add-point').disabled = $('simplify').disabled = !points;
  $('delete-point').disabled = selected == null || !points || points.length <= 3;
  $('add-point').setAttribute('aria-pressed', String(addingPoint));
  overlay.classList.toggle('photo-fit-adding', addingPoint);
  overlay.querySelectorAll('circle').forEach((circle, index) => {
    circle.setAttribute('aria-pressed', String(index === selected));
  });
  $('edit-status').textContent = addingPoint ? 'Click where the new point belongs. It will be inserted into the nearest edge.'
    : selected == null ? 'Select a handle to move or delete it.'
      : `Point ${selected+1} selected. Arrow keys move it; Delete or Backspace removes it.`;
}

function renderOutline(focus = false) {
  dragging = undefined;
  overlay.replaceChildren();
  svg('polygon', {}, overlay);
  points.forEach((_, index) => {
    const handle = svg('circle', {
      r: 2.1, tabindex: 0, role: 'button', 'aria-label': `Outline point ${index+1}`, 'data-index': index,
    }, overlay);
    handle.addEventListener('focus', () => { selected = index; updateEditor(); });
    handle.addEventListener('keydown', event => {
      if (['Delete', 'Backspace'].includes(event.key)) {
        event.preventDefault();
        deletePoint(index, true);
        return;
      }
      if (event.key === 'Insert') {
        event.preventDefault();
        const next = points[(index+1) % points.length];
        insertPoint(index, points[index].map((value, axis) => (value+next[axis])/2));
        return;
      }
      const shift = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!shift) return;
      event.preventDefault();
      rememberOutline();
      movePoint(index, points[index].map((value, axis) => value + shift[axis] * (event.shiftKey ? 2 : 0.25)));
    });
  });
  if (focus && selected != null) overlay.querySelector(`[data-index="${selected}"]`).focus();
}

function insertPoint(index, position) {
  if (points.length >= 1200) {
    $('edit-status').textContent = 'The outline has reached 1200 points. Simplify it before adding more.';
    return;
  }
  if (points.some(point => Math.hypot(point[0]-position[0], point[1]-position[1]) < 0.01)) {
    $('edit-status').textContent = 'Choose a position away from the existing points.';
    return;
  }
  rememberOutline();
  points.splice(index+1, 0, position);
  selected = index+1;
  addingPoint = false;
  renderOutline(true);
  drawOutline();
}

function deletePoint(index, focus = false) {
  if (points.length <= 3) {
    $('edit-status').textContent = 'An outline needs at least three points.';
    return;
  }
  rememberOutline();
  points.splice(index, 1);
  selected = Math.min(index, points.length-1);
  renderOutline(focus);
  drawOutline();
}

function drawOutline() {
  overlay.querySelector('polygon').setAttribute('points', points.map(p => p.join(',')).join(' '));
  overlay.querySelectorAll('circle').forEach((circle, index) => {
    circle.setAttribute('cx', points[index][0]);
    circle.setAttribute('cy', points[index][1]);
  });
  const { minX, maxX, minY, maxY } = bounds(points);
  const valid = validOutline(points);
  $('outline-status').textContent = valid
    ? `${points.length} points. Traced width ${(maxX-minX).toFixed(1)} mm × height ${(maxY-minY).toFixed(1)} mm.`
    : 'The edited outline crosses itself or is too small. Move the point back or reset the trace.';
  $('confirm').disabled = !valid;
  $('confirm').checked = false;
  updateEditor();
  updateDesign();
}

function overlayPoint(event) {
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(overlay.getScreenCTM().inverse());
}

function movePoint(index, pos) {
  const max = [scan.width / scan.scale, scan.height / scan.scale];
  points[index][0] = Math.max(0, Math.min(max[0], pos[0]));
  points[index][1] = Math.max(0, Math.min(max[1], pos[1]));
  drawOutline();
}

$('target').addEventListener('input', updateTarget);
$('print').addEventListener('click', printTarget);
$('download-target').addEventListener('click', () => downloadTarget());
$('download-sparse').addEventListener('click', () => downloadTarget(true));
$('image').addEventListener('change', loadPhoto);
$('choose').addEventListener('click', () => {
  $('image').removeAttribute('capture');
  $('image').click();
});
$('camera').addEventListener('click', () => {
  $('image').setAttribute('capture', 'environment');
  $('image').click();
});
$('camera').hidden = !(navigator.userAgentData?.mobile ||
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
$('threshold').addEventListener('input', retrace);
$('shadows').addEventListener('change', retrace);
$('polarity').addEventListener('change', () => { seed = undefined; retrace(); });
$('retrace').addEventListener('click', () => { seed = undefined; retrace(); });
$('simplify').addEventListener('click', () => {
  try {
    const simplified = simplifyOutline(points);
    rememberOutline();
    points = simplified;
    selected = undefined;
    addingPoint = false;
    renderOutline();
    drawOutline();
  } catch (error) {
    $('outline-status').textContent = error.message;
  }
});
$('add-point').addEventListener('click', () => { addingPoint = !addingPoint; updateEditor(); });
$('delete-point').addEventListener('click', () => deletePoint(selected));
$('undo').addEventListener('click', () => {
  points = history.pop();
  selected = undefined;
  addingPoint = false;
  renderOutline();
  drawOutline();
});
$('confirm').addEventListener('change', updateDesign);
for (const step of [1, 2, 3]) {
  $(`stage-${step}`).addEventListener('click', () => {
    selectPhase(step);
  });
  $(`stage-${step}`).addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const enabled = [1, 2, 3].filter(index => !$(`stage-${index}`).disabled);
    const index = enabled.indexOf(step);
    const next = event.key === 'Home' ? enabled[0] : event.key === 'End' ? enabled.at(-1)
      : enabled[(index + (event.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length];
    selectPhase(next);
  });
}
window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== $('customizer').contentWindow ||
      event.data?.type !== 'makerpanel-customizer-height') return;
  const { height } = event.data;
  if (!Number.isFinite(height) || height <= 0) return;
  const frame = $('customizer');
  const style = getComputedStyle(frame);
  frame.style.height = `${Math.ceil(height) + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth)}px`;
});
$('open-target').addEventListener('click', () => {
  if (!isPrintPlate($('paper').value)) $('target-dialog').showModal();
  downloadTarget();
});
$('close-target').addEventListener('click', () => $('target-dialog').close());
$('next-1').addEventListener('click', () => selectPhase(2));
$('next-2').addEventListener('click', () => selectPhase(3));
$('back-2').addEventListener('click', () => selectPhase(1));
window.addEventListener('pagehide', () => {
  if (imageUrl) URL.revokeObjectURL(imageUrl);
});
overlay.addEventListener('click', event => {
  if (!scan || event.target !== overlay) return;
  const { x, y } = overlayPoint(event);
  const px = Math.floor(x * scan.scale), py = Math.floor(y * scan.scale);
  if (px < 0 || py < 0 || px >= scan.width || py >= scan.height) return;
  if (addingPoint) {
    insertPoint(nearestOutlineEdge(points, [x, y]), [x, y]);
    return;
  }
  seed = py * scan.width + px;
  retrace();
});
$('trace-tools').addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  addingPoint = false;
  updateEditor();
});
overlay.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || event.target.dataset.index == null) return;
  selected = Number(event.target.dataset.index);
  event.target.focus();
  dragging = { index: selected, saved: false };
  event.target.setPointerCapture(event.pointerId);
});
overlay.addEventListener('pointermove', event => {
  if (!event.isPrimary || dragging == null) return;
  const { x, y } = overlayPoint(event);
  if (!dragging.saved) {
    rememberOutline();
    dragging.saved = true;
  }
  movePoint(dragging.index, [x, y]);
});
overlay.addEventListener('lostpointercapture', () => { dragging = undefined; });

if (!window.AR) {
  $('target-status').textContent = 'The photo-fit runtime did not load. Rebuild the website assets and reload this page.';
  $('target').disabled = $('capture').disabled = true;
} else {
  updateTarget();
}
