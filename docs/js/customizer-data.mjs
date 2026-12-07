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

export function validateOutput(bytes, format) {
  if (format === 'stl') {
    if (bytes.byteLength < 84) throw new Error('OpenSCAD produced an empty STL.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const triangles = view.getUint32(80, true);
    if (!triangles || bytes.byteLength !== 84 + triangles * 50) {
      throw new Error('OpenSCAD produced an empty or invalid binary STL.');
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

export async function exportParts({ parts, configuration, notices, convert, zip, onProgress }) {
  if (!parts.length) throw new Error('Select at least one part to download.');
  if (typeof notices !== 'string' || !notices.trim()) {
    throw new Error('Design attribution and license notices are missing. Rebuild the customizer assets.');
  }
  const names = new Set();
  for (const [index, part] of parts.entries()) {
    const name = `${part.token.replace(/[^a-z0-9_-]/gi, '_') || 'complete-model'}.${part.format}`;
    if (names.has(name)) throw new Error(`Duplicate export filename: ${name}`);
    names.add(name);
    onProgress(`Rendering ${index + 1} of ${parts.length}: ${part.token} (${part.format.toUpperCase()})`);
    const result = await convert({ ...configuration, ...(part.token ? { part: part.token } : {}) }, part.format);
    validateOutput(result, part.format);
    zip.file(name, result);
  }
  zip.file('parameters.json', JSON.stringify({ configuration, parts }, null, 2));
  zip.file('ATTRIBUTION.txt', notices);
  onProgress('Assembling ZIP in your browser...');
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
