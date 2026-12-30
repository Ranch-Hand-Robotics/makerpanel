// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import { bounds, validOutline } from './photo-fit-geometry.mjs';
import { planFit, scadSource } from './photo-fit-scad.mjs';
import { overrideArgs } from './customizer-data.mjs';

export function photoProjectKey(id) {
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(id)) throw new Error('Invalid photo project identifier.');
  return `makerpanel-photo-fit:${id}`;
}

export function outlineSvg(outline) {
  if (!validOutline(outline)) throw new Error('The trace must be a single valid outline.');
  const { minX, maxX, minY, maxY } = bounds(outline);
  const number = value => Number(value.toFixed(4));
  const width = number(maxX - minX), height = number(maxY - minY);
  const points = outline.map(([x, y]) => `${number(x - minX)},${number(maxY - y)}`).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}"><polygon points="${points}"/></svg>`;
}

export function createPhotoProject(outline) {
  if (!validOutline(outline)) throw new Error('Check the traced outline before opening the customizer.');
  return { version: 1, outline };
}

export async function photoProjectBundle(project, loadText) {
  if (project?.version !== 1 || !Array.isArray(project.outline) ||
      project.outline.length > 2000 ||
      !project.outline.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)) ||
      !validOutline(project.outline)) {
    throw new Error('This photo project is invalid. Return to the photo tool and trace it again.');
  }
  const options = { widthHP: 1, heightU: 1, thickness: 8, clearance: 0.6, lip: 2.5, tilt: 0 };
  const minimum = planFit(project.outline, options);
  options.widthHP = minimum.minHP;
  options.heightU = minimum.minU;
  const texts = Object.fromEntries(await Promise.all(['makerpanel/common.scad', 'makerpanel/panel.scad', 'makerpanel/rails.scad', 'makerpanel/joints.scad', 'photo-fit-clamshell.scad', 'photo-fit-tiles.scad', 'LICENSE']
    .map(async name => [name, await loadText(name)])));
  texts['photo-fit.scad'] = scadSource(project.outline, options);
  texts['traced-object.svg'] = outlineSvg(project.outline);
  const encode = text => btoa(Array.from(new TextEncoder().encode(text), byte => String.fromCharCode(byte)).join(''));
  return {
    input: '/workspace/photo-fit.scad',
    files: Object.fromEntries(Object.entries(texts).filter(([name]) => name !== 'LICENSE')
      .map(([name, text]) => [`/workspace/${name}`, encode(text)])),
    notices: `MakerPanel Photo to panel\nPhoto-fit geometry and MakerPanel library: Ranch Hand Robotics\nhttps://github.com/Ranch-Hand-Robotics/makerpanel/tree/main/features/photo-fit\nGeometry originally derived from the Ranch Hand Robotics Fixed Monitor Panel; maintained independently for photo fitting.\n\n${texts.LICENSE}`,
    svg: texts['traced-object.svg'],
  };
}

export function photoSourceFiles(bundle, configuration) {
  const files = Object.fromEntries(Object.entries(bundle.files).map(([name, content]) => [
    name.replace(/^\/workspace\//, ''),
    new TextDecoder().decode(Uint8Array.from(atob(content), char => char.charCodeAt(0))),
  ]));
  const source = files['photo-fit.scad'];
  if (typeof source !== 'string') throw new Error('The editable photo-fit OpenSCAD source is missing.');
  const assignments = new Map(overrideArgs(configuration).filter((_, index) => index % 2 === 1)
    .map(assignment => {
      const separator = assignment.indexOf('=');
      return [assignment.slice(0, separator), assignment.slice(separator+1)];
    }));
  const saved = new Set();
  files['photo-fit.scad'] = source.replace(/^([A-Za-z_$][\w$]*)\s*=\s*[^;\r\n]*;/gm, (assignment, name) => {
    if (!assignments.has(name)) return assignment;
    if (saved.has(name)) throw new Error(`The OpenSCAD setting ${name} has more than one assignment.`);
    saved.add(name);
    return `${name} = ${assignments.get(name)};`;
  });
  for (const name of assignments.keys()) {
    if (!saved.has(name)) throw new Error(`Cannot save the OpenSCAD setting ${name}: its parameter assignment is missing.`);
  }
  files['README.txt'] = 'MakerPanel Photo to panel (millimeters)\n\nExtract the entire ZIP, keeping the makerpanel folder and all SCAD/SVG files together.\nOpen photo-fit.scad in OpenSCAD. The browser customizer settings are already set in that file; no preset or command-line overrides are needed.\nphoto-fit-clamshell.scad and photo-fit-tiles.scad belong to the standalone Photo to panel feature; no gallery example is required.\nEdit traced-object.svg to refine the outline, preserving its millimeter canvas size. If changing overall dimensions, update outline_width/outline_height in photo-fit.scad and recheck fit.\nThe original photograph is not included.\nMeasure Object thickness and Upper lip overlap before printing. Choose assembly for a fit-check view; export makerpanel and bottom separately. Oversized parts use the print-bed settings to split into tiles. The traced debug object is excluded from STL.\nPreserve the design and library notices in ATTRIBUTION.txt when sharing.\n';
  return files;
}

export function sharePanelUrl(configuration) {
  const url = new URL('https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new');
  url.searchParams.set('template', 'submit-panel.yml');
  url.searchParams.set('settings', JSON.stringify(configuration, null, 2));
  return url.href;
}
