// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import path from 'node:path';

export function filamentPalette(source) {
  const declaration = source.match(/\bFILAMENT_COLORS\s*=\s*(\[[\s\S]*?\n\]);/);
  if (!declaration) throw new Error('Shared filament palette is missing from common.scad.');
  const entries = JSON.parse(declaration[1]);
  if (!Array.isArray(entries) || !entries.length || entries.some(entry =>
    !Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string' || !entry[0].trim() ||
    typeof entry[1] !== 'string' || !/^#[0-9a-f]{6}$/i.test(entry[1])) ||
    new Set(entries.map(entry => entry[0])).size !== entries.length) {
    throw new Error('Shared filament palette must contain unique names and six-digit hex colors.');
  }
  return Object.fromEntries(entries);
}

export function modelNotices(panel, bundle, documents) {
  const sections = [
    `${panel.title || panel.slug}\nContributor: ${panel.contributor}\nSource: ${panel.panel_url}`,
    'These parts were generated with the configuration in parameters.json. Geometry may differ from the source defaults. Preserve the applicable design attribution and license when sharing. Repository and dependency licenses apply to their respective materials, not as a blanket license for every design.',
  ];
  const included = new Set();
  for (const [filename, encoded] of Object.entries(bundle.files)) {
    const relative = filename.replace(/^\/workspace\//, '');
    if (relative.endsWith('.scad')) {
      const header = Buffer.from(encoded, 'base64').toString('utf8')
        .match(/^(?:\s|\/\/[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*/)?.[0].trim();
      if (header && /copyright|license|SPDX/i.test(header)) {
        sections.push(`Source notices: ${relative}\n${header}`);
      }
    }
    let directory = path.posix.dirname(relative);
    while (true) {
      for (const [name, text] of documents) {
        if (path.posix.dirname(name) !== directory || included.has(name)
            || directory === '.' && /^readme/i.test(name)) continue;
        included.add(name);
        sections.push(`Notice document: ${name}\n${text}`);
      }
      if (directory === '.') break;
      directory = path.posix.dirname(directory);
    }
  }
  return `${sections.join('\n\n---\n\n')}\n`;
}

export function resolveInclude(name, reference, inputs) {
  const candidates = [
    path.posix.join(path.posix.dirname(name), reference),
    path.posix.normalize(reference),
    path.posix.join('makerpanel', reference),
  ];
  const found = candidates.find(candidate => inputs.has(candidate));
  if (!found) throw new Error(`${name}: cannot resolve OpenSCAD include <${reference}>`);
  return found;
}

export function modelFiles(source, inputs) {
  if (!inputs.has(source)) throw new Error(`Missing OpenSCAD source: ${source}`);
  const files = {};
  const visited = new Set();
  function visit(name) {
    if (visited.has(name)) return;
    visited.add(name);
    const bytes = inputs.get(name);
    if (!name.endsWith('.scad')) {
      files[`/workspace/${name}`] = bytes.toString('base64');
      return;
    }
    // Keep strings and line breaks intact; commented-out includes are not dependencies.
    const rewritten = bytes.toString('utf8').replace(
      /"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\/|\b(include|use)\s*<([^>]+)>/g,
      (token, directive, ref) => {
        if (!directive) return token;
        const dependency = resolveInclude(name, ref, inputs);
        visit(dependency);
        return `${directive} </workspace/${dependency}>`;
      },
    );
    files[`/workspace/${name}`] = Buffer.from(rewritten).toString('base64');
    const directory = `${path.posix.dirname(name)}/`;
    for (const asset of inputs.keys()) {
      if (asset.startsWith(directory) && !asset.endsWith('.scad')) visit(asset);
    }
  }
  visit(source);
  return { input: `/workspace/${source}`, files };
}
