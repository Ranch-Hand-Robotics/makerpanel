// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import { overrideArgs, validateOutput } from './customizer-data.mjs';

// babylon_ros's default worker uses --preview. Manufacturing downloads need
// full CSG evaluation and must reject compiler errors and missing dependencies.
self.onmessage = async ({ data }) => {
  const logs = [];
  try {
    const { createOpenSCAD } = await import(data.openscadScriptUrl);
    const { addFonts } = await import(new URL('openscad.fonts.js', data.openscadScriptUrl).href);
    const runtime = await createOpenSCAD({
      noInitialRun: true,
      print: line => logs.push(String(line)),
      printErr: line => logs.push(String(line)),
    });
    const instance = runtime.getInstance?.() || runtime;
    addFonts(instance);
    for (const [name, content] of Object.entries(data.libraryFiles)) {
      instance.FS.mkdirTree(name.slice(0, name.lastIndexOf('/')));
      const bytes = Uint8Array.from(atob(content), char => char.charCodeAt(0));
      instance.FS.writeFile(name, bytes);
    }
    instance.FS.chdir(data.input.slice(0, data.input.lastIndexOf('/')));
    const output = `/output.${data.exportFormat}`;
    const args = ['-o', output, '--backend=Manifold'];
    if (data.exportFormat === 'stl') args.push('--export-format=binstl');
    args.push(...overrideArgs(data.parameterOverrides), data.input);
    const code = instance.callMain(args);
    if (logs.some(line => /ERROR:|Can't open|Cannot open|Could not (?:open|read)|WARNING:.*(?:Ignoring unknown|undefined)/i.test(line))) {
      throw new Error(logs.join('\n'));
    }
    if (data.allowEmpty === true && (code === 0 || code === 1) &&
        logs.some(line => /^Current top level object is empty\.?$/.test(line.trim()))) {
      self.postMessage({ success: true, empty: true });
      return;
    }
    if (code && code !== 0) throw new Error(`OpenSCAD exited with status ${code}`);
    const outputData = instance.FS.readFile(output);
    validateOutput(outputData, data.exportFormat);
    self.postMessage({ success: true, outputData, outputFormat: data.exportFormat });
  } catch (error) {
    self.postMessage({ success: false, error: `${error.message || error}\n${logs.join('\n')}` });
  }
};
