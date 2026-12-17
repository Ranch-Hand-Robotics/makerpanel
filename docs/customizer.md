---
title: Customize a design
description: Customize open MakerPanel designs and download print-ready STL and laser-cut SVG parts, rendered entirely in your browser.
---

<section class="customizer-heading">
  <a class="text-link" href="gallery.html">Back to the parts bin</a>
  <p class="eyebrow">OPEN DESIGNS / MAKE IT YOURS</p>
  <h1 id="model-title">Customize a design.</h1>
  <p id="model-description">Choose an OpenSCAD design from the gallery to get started.</p>
  <a id="model-source" class="text-link" hidden>Explore source files</a>
</section>
<div id="customizer-status" role="status" aria-live="polite">Opening the customizer...</div>
<div id="customizer-workspace" class="customizer-workspace" hidden>
  <section class="customizer-preview" aria-label="Model preview">
    <div id="preview-viewport" class="customizer-viewport" aria-busy="false">
      <canvas id="renderCanvas" aria-label="Interactive 3D model preview" tabindex="0"></canvas>
      <img id="svg-preview" alt="Rendered 2D profile" hidden>
      <div id="preview-progress" class="customizer-preview-progress" role="status" hidden>
        <span>Rendering preview...</span>
        <progress aria-label="Rendering preview"></progress>
      </div>
    </div>
  </section>
  <section class="customizer-preview-tools" aria-label="Preview controls">
    <div class="customizer-actions">
      <button id="reset-camera" class="customizer-camera" type="button">Reset view</button>
      <button class="button button-dark" id="update-preview" type="submit" form="customizer-form">Update preview</button>
      <button id="reset-parameters" type="button">Reset parameters</button>
    </div>
    <p class="customizer-camera">Drag to orbit / right-drag to pan / scroll or pinch over the model to zoom. Zoom sensitivity scales with the viewing distance.</p>
    <p>Preview updates after a 1.2-second pause in typing. Choose <strong>Update preview</strong> to apply changes immediately. 2D outputs are shown as SVG profiles. Downloads retain their original dimensions in millimeters.</p>
  </section>
  <form id="customizer-form" class="customizer-controls" aria-label="Design customizer">
    <fieldset id="customizer-fields">
      <legend>Shape your design</legend>
      <div id="parameter-controls" class="customizer-parameters" role="region" aria-label="Design parameters" tabindex="0"></div>
    </fieldset>
  </form>
  <section id="other-items-needed" class="customizer-other-items" aria-labelledby="other-items-title" tabindex="0" hidden>
    <h2 id="other-items-title">Other items needed</h2>
    <p class="affiliate-disclosure">Some links are affiliate links. Ranch Hand Robotics may earn a commission from purchases made through MakerPanel.tech, at no additional cost to you.</p>
    <ul id="other-items-list"></ul>
  </section>
  <section class="customizer-downloads" aria-label="Downloads and Cart">
    <fieldset id="customizer-download-fields">
      <legend>Downloads and Cart</legend>
      <p id="manufacturing-note" class="manufacturing-note" hidden><strong>Fabrication note:</strong> <span></span></p>
      <fieldset id="standard-download-parts" class="customizer-parts">
        <legend>Choose parts to download</legend>
        <p>Select the parts you need and their output format. Assembly views are unchecked by default.</p>
        <div id="download-parts"></div>
      </fieldset>
      <button class="button button-dark" id="download-zip" type="button">Render &amp; download ZIP</button>
      <p id="standard-download-help">No account, payment, or server rendering. Each selected part is rendered with OpenSCAD WASM and zipped on your device. Complex parts may take several minutes.</p>
      <section id="photo-downloads" hidden>
        <p>The standalone photo-fit clamshell uses your traced SVG as its cavity. Measure <strong>Object thickness</strong> and set <strong>Upper lip overlap</strong> to a clear bezel area. HP and U start at the next whole sizes that fit the shell, retainer and rail strips. Enable <strong>Above MakerPanel only</strong> to keep the assembled back flush at Z=0, with screws from underneath into blind pilots and closed mounting-boss tops. Choose screws that cannot bottom out in the 6 mm pilots. <strong>Show traced object</strong> adds a translucent debug reference, never printable geometry. <strong>Print bed size</strong> defaults to 300 × 300 mm; oversized parts split automatically with integral sliding dovetails. <strong>Download Parts</strong> includes every nonempty tile as a separate STL, editable OpenSCAD with your current settings already set, the traced SVG, required libraries, and attribution. Assembly and debug views are excluded from the STLs. See <a href="photo-fit-troubleshooting.html#printing-and-joining-oversized-parts" target="_blank" rel="noopener noreferrer">printing and joining guidance</a> before fabrication.</p>
        <div class="customizer-actions">
          <button id="photo-download-parts" class="button button-dark" type="button">Download Parts</button>
          <button id="photo-download-svg" type="button">Download traced SVG</button>
        </div>
        <a id="photo-share" class="button button-dark" href="https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new?template=submit-panel.yml" target="_blank" rel="noopener noreferrer" title="Opens the Submit a Panel Design issue on GitHub, where you enter Panel Name and an optional purchase link. Attach the ZIP manually; GitHub links cannot upload attachments. Supply a finished-panel Cover image if desired; otherwise CI renders the OpenSCAD assembly. The optional svg-preview.png attachment is only a reference trace. Your original photo is never included.">Share on MakerPanel.tech</a>
      </section>
    </fieldset>
  </section>
</div>
<dialog id="download-progress" class="customizer-progress" aria-labelledby="download-progress-title" aria-describedby="download-progress-help">
  <h2 id="download-progress-title" tabindex="-1" autofocus>Preparing your parts</h2>
  <progress aria-label="Rendering and packaging parts"></progress>
  <p id="download-progress-message" role="status" aria-live="polite">Starting OpenSCAD...</p>
  <p id="download-progress-help">Rendering and ZIP creation run on your device. Complex parts may take several minutes. Keep this page open until your download is ready.</p>
</dialog>
<noscript><p>This customizer requires JavaScript and WebAssembly. You can still browse source files in the <a href="gallery.html">gallery</a> and render them in desktop OpenSCAD.</p></noscript>
<p class="customizer-runtime-notice">Powered by <a href="https://github.com/Ranch-Hand-Robotics/babylon_ros">babylon_ros</a> and <a href="https://github.com/openscad/openscad">OpenSCAD</a>. OpenSCAD WASM was built by Ranch Hand Robotics and is GPL-2.0-or-later; <a href="generated/customizer/OpenSCAD-COPYING.txt">license</a> and <a href="https://github.com/Ranch-Hand-Robotics/openscad-wasm">runtime source</a>.</p>
<script src="generated/customizer/babylon.js"></script>
<script src="generated/customizer/babylonjs.loaders.js"></script>
<script src="js/customizer-runtime.js"></script>
<script src="generated/customizer/ros.js"></script>
<script src="generated/customizer/jszip.js"></script>
<script type="module" src="js/customizer.js"></script>
