---
title: Customize a design
description: Customize open MakerPanel designs and download print-ready STL and laser-cut SVG parts, rendered entirely in your browser.
---
<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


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
    <p class="affiliate-disclosure">Some links are affiliate links. The author of this panel or Ranch Hand Robotics, LLC may receive compensation through affiliate links, at no additional cost to you.</p>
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
        <p>The photo-fit clamshell uses your traced SVG as its cavity. Measure <strong>Object thickness</strong> and set <strong>Upper lip overlap</strong> so it clears the controls. <strong>Above MakerPanel only</strong> keeps the assembled back flush, with screws from underneath. Choose screws that cannot bottom out in the 6 mm pilots. <strong>Show traced object</strong> is a preview only. See the <a href="photo-fit-troubleshooting.html#printing-and-joining-oversized-parts" target="_blank" rel="noopener noreferrer">printing and joining guidance</a> for exporting parts and tiles in desktop OpenSCAD.</p>
        <p>The design ZIP includes editable OpenSCAD with your current settings, the traced SVG, a preview, libraries, and attribution. It does not include STLs or your original photo.</p>
        <div class="customizer-actions">
          <button id="photo-download-design" class="button button-dark" type="button">Download your design</button>
        </div>
        <p id="photo-share-help">To share, download your design first. Then open the prefilled GitHub form, attach <code>makerpanel-photo-design.zip</code> under <strong>Design attachments</strong>, and wait for the upload to finish before submitting.</p>
        <div class="customizer-actions">
          <a id="photo-share" class="button button-dark" href="https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new?template=submit-panel.yml" target="_blank" rel="noopener noreferrer" aria-describedby="photo-share-help">Share your design</a>
        </div>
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
