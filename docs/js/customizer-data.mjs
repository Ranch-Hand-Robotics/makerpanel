// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

export function customizerUrl(panel, base) {
  if (!panel.scadFile || !panel.slug) return null;
  const url = new URL('customizer.html', base);
  url.searchParams.set('panel', panel.slug);
  return url.href;
}

export function purchaseUrl(value) {
  if (typeof value !== 'string' || /\s/.test(value)) throw new Error('Invalid purchase link.');
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
    throw new Error('Purchase links must use an absolute HTTP(S) URL without credentials.');
  }
  return url.href;
}

export function matchingPurchaseItems(items, configuration) {
  if (!Array.isArray(items)) throw new Error('Other items needed must be a list.');
  return items.filter(item => {
    if (!item || typeof item !== 'object') throw new Error('Invalid purchase item.');
    if (!item.when) return true;
    return Object.entries(item.when).every(([name, value]) => {
      if (!Object.hasOwn(configuration, name)) throw new Error(`Unknown purchase condition parameter: ${name}`);
      return configuration[name] === value;
    });
  });
}

export function defaultFormat(part, assets = []) {
  return /(?:_2d|_laser)$/.test(part) || assets.some(asset => asset.endsWith(`.${part}.svg`))
    ? 'svg' : 'stl';
}

export function customizerVariables(parsed, source) {
  const lines = source.split(/\r?\n/);
  return parsed.map(variable => {
    const comment = lines[variable.line - 1]?.match(/;\s*\/\/\s*(.*)$/)?.[1] || '';
    const constraint = comment.match(/^\[([^\]]*)\]/)?.[1];
    const trailingDescription = comment.replace(/^\[[^\]]*\]\s*(?:\/\/\s*)?/, '').trim();
    const description = variable.description ||
      (trailingDescription && !/^[\d.]+$/.test(trailingDescription) ? trailingDescription : undefined);
    const options = variable.options || (variable.valueType === 'string' && constraint &&
      !/^\s*\d+\s*$/.test(constraint)
      ? constraint.split(',').filter(value => value.trim()).map(value => {
        const [token, ...label] = value.split(':');
        return { value: token.trim(), label: label.join(':').trim() || token.trim() };
      }) : undefined);
    return { ...variable, description, options };
  });
}

export function parameterLabel(variable) {
  if (variable.description) return variable.description;
  const words = variable.name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  return words[0].toUpperCase() + words.slice(1);
}

const millimetersPerHp = 5.08;
const millimetersPerU = 44.45;
const sizeParameterScales = new Map([
  ['horizontalPitch', millimetersPerHp], ['horizontal_pitch', millimetersPerHp],
  ['panel_hp', millimetersPerHp],
  ['verticalUnits', millimetersPerU], ['vertical_units', millimetersPerU],
  ['panel_u', millimetersPerU],
]);
const dimensionFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 4, useGrouping: false });

export function parameterLengthFormatter(name) {
  const scale = sizeParameterScales.get(name);
  if (!scale) return null;
  return value => {
    const mm = Number.isFinite(value) && value >= 0 ? value * scale : NaN;
    if (!Number.isFinite(mm)) return '';
    return `${dimensionFormat.format(mm)} mm / ${dimensionFormat.format(mm / 25.4)} in`;
  };
}

export function previewColor(configuration, palette) {
  if (!Object.hasOwn(configuration, 'filament_color')) return null;
  const name = configuration.filament_color;
  if (typeof name !== 'string' || !palette || !Object.hasOwn(palette, name) ||
      !/^#[0-9a-f]{6}$/i.test(palette[name])) {
    throw new Error(`Unknown filament color: ${name}`);
  }
  return palette[name];
}

export function overrideArgs(values) {
  return Object.entries(values).flatMap(([name, value]) => {
    if (!/^[A-Za-z_$][\w$]*$/.test(name)) throw new Error(`Invalid parameter: ${name}`);
    if (typeof value === 'number' && !Number.isFinite(value) ||
        Array.isArray(value) && !value.every(item => typeof item === 'number' && Number.isFinite(item))) {
      throw new Error(`Invalid numeric value for ${name}`);
    }
    if (!['string', 'number', 'boolean'].includes(typeof value) && !Array.isArray(value)) {
      throw new Error(`Unsupported value for ${name}`);
    }
    return ['-D', `${name}=${JSON.stringify(value)}`];
  });
}

export function validateOutput(bytes, format, maxSize) {
  if (format === 'stl') {
    if (bytes.byteLength < 84) throw new Error('OpenSCAD produced an empty STL.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const triangles = view.getUint32(80, true);
    if (!triangles || bytes.byteLength !== 84 + triangles * 50) {
      throw new Error('OpenSCAD produced an empty or invalid binary STL.');
    }
    if (maxSize) {
      const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
      for (let offset = 84; offset < bytes.byteLength; offset += 50) {
        for (let vertex = 0; vertex < 3; vertex++) {
          for (let axis = 0; axis < 2; axis++) {
            const value = view.getFloat32(offset + 12 + vertex * 12 + axis * 4, true);
            if (!Number.isFinite(value)) throw new Error('OpenSCAD produced a nonfinite STL vertex.');
            min[axis] = Math.min(min[axis], value);
            max[axis] = Math.max(max[axis], value);
          }
        }
      }
      if (max.some((value, axis) => value - min[axis] > maxSize[axis] + 0.0001)) {
        throw new Error(`Rendered tile exceeds the ${maxSize.join(' × ')} mm print bed.`);
      }
    }
  } else if (format === 'svg') {
    const text = new TextDecoder().decode(bytes);
    if (!/<svg\b/.test(text) || !/<(?:path|polygon|polyline|circle|rect|ellipse)\b/.test(text)) {
      throw new Error('OpenSCAD produced an empty or invalid SVG.');
    }
  } else {
    throw new Error(`Unsupported export format: ${format}`);
  }
}

export function controlBoxExportParts(parts, configuration) {
  const { horizontalPitch = 35, verticalUnits = 3, layers = 3,
    bed_size: bed = 220, split_columns: columns = 0,
    split_rows: rows = 0, greebles = true, greeble_style: style = 'cyberpunk', mounting = 'none',
    power_panel: powerPanel = false } = configuration;
  if (!Number.isInteger(horizontalPitch) || horizontalPitch < 24 ||
      !Number.isInteger(verticalUnits) || verticalUnits < 2 ||
      !Number.isInteger(layers) || layers < 2) {
    throw new Error('Invalid control-box MakerPanel units: width >= 24HP, length >= 2U, depth >= 2 layers including the base.');
  }
  // Millimeter overrides are hidden source/CLI settings, not Customizer inputs.
  const frame = horizontalPitch * millimetersPerHp - 11;
  const spacing = verticalUnits * millimetersPerU - 11;
  const baseHeight = powerPanel ? 3 + 2 * 3.2 + 30 + 2 * 0.2 : 18;
  const width = configuration.width ?? frame + 15 + 2 * (3.2 + 0.6);
  const length = configuration.length ?? spacing + 15 + 2 * (3.2 + 0.6);
  const height = configuration.height ?? baseHeight + (layers - 1) * millimetersPerU;
  if (![width, length, height, bed].every(value => Number.isFinite(value) && value > 0) ||
      ![columns, rows].every(value => Number.isInteger(value) && value >= 0 && value <= 40) ||
      typeof powerPanel !== 'boolean') {
    throw new Error('Invalid control-box dimensions or M × N split.');
  }
  // Match the SCAD cell grid and conservative tongue/detail envelope.
  const relief = greebles && style !== 'none' ? 1.2 : 0;
  const span = bed - 2 * (4 + Math.max(relief, mounting === 'tabs' ? 8 : 0)) - 2;
  const nx = columns || Math.ceil(width / span);
  const ny = rows || Math.ceil(length / span);
  const tiers = layers - 1;
  if (bed < 100 || span <= 60 || width / nx > span || length / ny > span ||
      frame < 24 * millimetersPerHp - 11 || spacing < 2 * millimetersPerU - 11 || tiers < 1) {
    throw new Error('Control-box dimensions or M × N split do not fit the usable bed and rail footprint.');
  }
  if (powerPanel && frame - 11 <= 160 + 2 * (3.2 + 0.2)) {
    throw new Error('Set width to at least 38HP: clear rear pillar span must exceed the 160mm cyberdeck rear panel and its mounting border.');
  }
  return parts.flatMap(part => {
    if (!['base_MxN', 'tier_MxN'].includes(part.token)) return [part];
    const base = part.token === 'base_MxN';
    const inner = [frame - 15, spacing - 15];
    const cells = [];
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const c = [-width / 2 + x * width / nx, -length / 2 + y * length / ny,
          -width / 2 + (x + 1) * width / nx, -length / 2 + (y + 1) * length / ny];
        if (base || !(c[0] >= -inner[0] / 2 && c[2] <= inner[0] / 2 &&
              c[1] >= -inner[1] / 2 && c[3] <= inner[1] / 2)) cells.push([x, y]);
      }
    }
    const copies = base ? 1 : tiers;
    return Array.from({ length: copies }, (_, tier) => cells.map(([x, y]) => ({
      ...part,
      token: `${base ? 'base' : 'tier'}_${x}x${y}`,
      name: `${base ? 'base' : `tier-${tier + 1}`}-x${x + 1}-y${y + 1}`,
    }))).flat();
  });
}

export async function exportParts({ parts, configuration, notices, convert, zip, onProgress }) {
  if (!parts.length) throw new Error('Select at least one part to download.');
  if (typeof notices !== 'string' || !notices.trim()) {
    throw new Error('Design attribution and license notices are missing. Rebuild the customizer assets.');
  }
  const names = new Set();
  const rendered = [];
  for (const [index, part] of parts.entries()) {
    const name = `${(part.name ?? part.token).replace(/[^a-z0-9_-]/gi, '_') || 'complete-model'}.${part.format}`;
    if (names.has(name)) throw new Error(`Duplicate export filename: ${name}`);
    names.add(name);
    onProgress(`Rendering ${index + 1} of ${parts.length}: ${part.name ?? part.token} (${part.format.toUpperCase()})`);
    const result = await convert({ ...configuration,
      ...(part.token ? { part: part.token } : {}) }, part.format, { allowEmpty: part.optional === true });
    if (result === null && part.optional === true) {
      onProgress(`Skipping empty tile: ${part.token}`);
      continue;
    }
    validateOutput(result, part.format, part.maxSize);
    zip.file(name, result);
    rendered.push(part);
  }
  if (!rendered.length) throw new Error('No printable geometry was found in the selected parts.');
  zip.file('parameters.json', JSON.stringify({ configuration, parts: rendered }, null, 2));
  zip.file('ATTRIBUTION.txt', notices);
  onProgress('Assembling ZIP in your browser...');
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
