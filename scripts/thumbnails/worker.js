// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import OpenSCAD from '/wasm/openscad.js';
import { addFonts } from '/wasm/openscad.fonts.js';

self.onmessage = async ({ data }) => {
  const logs = [];
  let submissionError = false;
  let submissionReason;
  try {
    const runtime = await OpenSCAD({
      noInitialRun: true,
      print: line => logs.push(String(line)),
      printErr: line => logs.push(String(line)),
    });
    const instance = runtime.getInstance?.() || runtime;
    addFonts(instance);
    const files = await (await fetch('/inputs.json')).json();
    for (const [virtualPath, url] of files) {
      instance.FS.mkdirTree(virtualPath.slice(0, virtualPath.lastIndexOf('/')));
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Cannot load ${virtualPath}`);
      instance.FS.writeFile(virtualPath, new Uint8Array(await response.arrayBuffer()));
    }
    instance.FS.chdir(data.input.slice(0, data.input.lastIndexOf('/')));
    let input = data.input;
    if (data.module) {
      input = '/thumbnail-entry.scad';
      instance.FS.writeFile(input, `use <${data.input}>\n${data.module}();\n`);
    }
    self.postMessage({ type: 'compiling' });
    submissionError = true;
    submissionReason = 'cad-compile';
    const status = instance.callMain([
      '-o', '/preview.stl', '--backend=Manifold', '--export-format=binstl',
      ...data.args, input,
    ]);
    if (logs.some(line => /Can't (?:open|find)|Cannot open|Could not (?:open|read)/i.test(line))) {
      submissionReason = 'cad-dependencies';
      throw new Error('OpenSCAD reported missing or unreadable dependencies');
    }
    if (status && status !== 0) {
      if (logs.some(line => /top level object.*(?:empty|not a 3D object)/i.test(line))) {
        submissionReason = 'cad-empty';
      }
      throw new Error(`OpenSCAD exited ${status}`);
    }
    // Recovered CGAL diagnostics can contain "error:" despite a successful render.
    if (logs.some(line => /^ERROR:/i.test(line))) {
      throw new Error('OpenSCAD reported missing geometry or an error');
    }
    const output = instance.FS.readFile('/preview.stl');
    if (output.length < 84) {
      submissionReason = 'cad-empty';
      throw new Error('Empty geometry');
    }
    self.postMessage({ output, logs });
  } catch (error) {
    self.postMessage({ error: String(error.message || error), logs, submissionError, submissionReason });
  }
};