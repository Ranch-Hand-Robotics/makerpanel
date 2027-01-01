---
title: Photo to panel
description: Print a calibration target, trace a photo to SVG, and customize your MakerPanel in OpenSCAD.
---
<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


<div class="photo-fit">
  <a class="text-link" href="create-panel.html">Back to Start building</a>
  <p class="eyebrow">MAKERPANEL TOOLS / PHOTO FIT</p>
  <h1>Make a panel from a photo</h1>
  <p>Trace an object at real-world size, then customize its own 3D rear-loading clamshell. Your SVG defines the object cavity; set its thickness and the upper retaining lip in OpenSCAD. Your photo stays on your device.</p>
  <noscript><p>This tool requires JavaScript. See the <a href="openscad.html">OpenSCAD workflow</a> for manual design.</p></noscript>
  <nav class="photo-fit-stages" role="tablist" aria-label="Photo to panel stages">
    <button id="photo-stage-1" role="tab" type="button" aria-controls="photo-phase-1" aria-current="step" aria-selected="true"><strong>1. Print Calibration Target</strong><span>If you need a new target</span></button>
    <span class="photo-fit-arrow" aria-hidden="true">&rarr;</span>
    <button id="photo-stage-2" role="tab" type="button" aria-controls="photo-phase-2" aria-selected="false" tabindex="-1"><strong>2. Photograph and trace</strong><span>Choose a photo and check the outline</span></button>
    <span class="photo-fit-arrow" aria-hidden="true">&rarr;</span>
    <button id="photo-stage-3" role="tab" type="button" aria-controls="photo-phase-3" aria-selected="false" tabindex="-1" disabled><strong>3. Customize and share</strong><span>Available after checking your trace</span></button>
  </nav>
  <section id="photo-phase-1" class="photo-fit-panel" role="tabpanel" aria-labelledby="photo-stage-1">
    <h2>Print a calibration target if needed</h2>
    <p>For Letter or A4, enter the object's approximate width and height to print a target with enough room. xTool targets always fill one plate at its exact outer dimensions, with calibration content inset from the edges. Already have a target? Select Next; its layout is detected from the markers in your photo.</p>
    <fieldset id="photo-target">
      <legend>Approximate object size</legend>
      <div class="photo-fit-fields">
        <label>Paper or plate <select id="photo-paper"><option value="letter">US Letter</option><option value="a4">A4</option><option value="xtool-omni-o1-mini">xTool Omni O1 Mini Plate (13" x 4.8")</option><option value="xtool-omni-o1-large">xTool Omni O1 Large Plate (13" x 16.5")</option></select></label>
        <label>Approximate width (mm) <input id="photo-width" type="number" min="20" step="any" value="150"></label>
        <label>Approximate height (mm) <input id="photo-height" type="number" min="20" step="any" value="60"></label>
      </div>
      <p id="photo-target-help">The tool adds room for the markers and defaults to landscape, switching to portrait only when it uses fewer sheets, and tiling if needed. A 150 × 60 mm object fits on one landscape Letter or A4 sheet.</p>
      <p id="photo-target-status" role="status"></p>
    </fieldset>
    <div class="photo-fit-actions photo-fit-stage-actions">
      <button id="photo-open-target" class="button button-dark" type="button">Print Calibration Target</button>
      <button id="photo-next-1" class="button button-dark" type="button">Next</button>
    </div>
  </section>
  <dialog id="photo-target-dialog" aria-labelledby="photo-target-title">
    <h2 id="photo-target-title">Print Calibration Target</h2>
  <fieldset>
    <legend>1. Print a calibration target</legend>
    <p id="photo-target-summary"></p>
    <p>The standard paper SVG has a white background. xTool SVGs have a transparent background, keeping white inside each marker and around it as a border. Download Sparse SVG fills only the black areas, leaving the rest transparent; use it on a white surface. Tiled paper targets download as a ZIP containing one SVG per sheet. Keep the SVG at its original millimeter size.</p>
    <div class="photo-fit-actions">
      <button id="photo-download-target" class="button button-dark" type="button" disabled>Download SVG</button>
      <button id="photo-download-sparse" class="button button-dark" type="button" disabled>Download Sparse SVG</button>
    </div>
    <p id="photo-download-status" role="status"></p>
    <button id="photo-print" class="button button-dark" type="button" disabled>Print or save target PDF</button>
    <details>
      <summary>Printing and joining sheets</summary>
      <ol>
        <li>Use the selected paper size, the orientation shown above, and 100% or Actual size. Disable browser headers and footers. Do not use Fit to page.</li>
        <li>Measure the 100 mm bars in both directions with a ruler before trimming. If either is off by more than 0.5 mm, correct the print settings and print again.</li>
        <li>For a tiled target, trim the marked left and top edges on internal sheets. Keep the right and bottom margins as overlap tabs. Align the trimmed edges to the corner ticks of neighboring sheets and tape underneath. Keep the target flat; tape, shadows, and gaps can be picked up by the trace.</li>
        <li>To reuse a preprinted target, go straight to Photograph and trace. Its markers identify the paper, orientation and sheet layout automatically.</li>
      </ol>
      <p>If an embedded browser reports that the app does not support print preview, open this page in a standalone browser such as Edge, Chrome, or Firefox, then print from there.</p>
    </details>
  </fieldset>
    <button id="photo-close-target" class="button button-dark" type="button">Done</button>
  </dialog>

  <section id="photo-phase-2" class="photo-fit-panel" role="tabpanel" aria-labelledby="photo-stage-2" hidden>
  <fieldset id="photo-capture">
    <legend>2. Photograph and trace</legend>
    <p id="photo-matching-target">Target layout is detected automatically from the markers.</p>
    <p>Place the object or a flat silhouette on a printed target. Photograph straight down with at least six markers visible, including one near each corner.</p>
    <p><a href="photo-fit-troubleshooting.html" target="_blank" rel="noopener noreferrer" aria-label="Troubleshooting and how it works (opens in a new tab)">Troubleshooting and how it works</a></p>
    <div class="photo-fit-actions">
      <input id="photo-image" type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" aria-label="Choose a PNG or JPG photo" aria-describedby="photo-file-help" hidden>
      <button id="photo-choose" type="button" aria-controls="photo-image">Choose file</button>
      <button id="photo-camera" type="button" aria-controls="photo-image" hidden>Take a photo</button>
    </div>
    <p id="photo-file-help">PNG or JPG. Convert HEIC first.</p>
    <p id="photo-filename" class="photo-fit-filename" role="status">No file chosen</p>
    <img id="photo-original" class="photo-fit-original" alt="Selected photo" hidden>
    <div class="photo-fit-fields">
      <label>Foreground <select id="photo-polarity"><option value="dark">Dark on light</option><option value="light">Light on dark</option></select></label>
      <label>Threshold <input id="photo-threshold" type="range" min="25" max="230" value="135"></label>
    </div>
    <label class="photo-fit-check"><input id="photo-shadows" type="checkbox" aria-describedby="photo-shadows-help"><span>Reduce shadows</span></label>
    <p id="photo-shadows-help">Try this if a shadow becomes part of the blue outline. Turn it off if parts of the object disappear.</p>
    <p id="photo-capture-status" role="status">Choose a photo of a printed target to begin.</p>
    <div id="photo-trace-tools" hidden>
      <p>Adjust <strong>Threshold</strong>, click inside the object to select it, or drag the blue outline's handles. Select a handle and use <strong>Delete point</strong> to remove it. Choose <strong>Add point</strong>, then click where a new outline point belongs. Check its dimensions before continuing.</p>
      <p><strong>Simplify outline</strong> removes unnecessary points without retracing the photo. Check small details afterward, and use <strong>Undo outline change</strong> if needed.</p>
      <div class="photo-fit-actions">
        <button id="photo-add-point" type="button" aria-pressed="false" disabled>Add point</button>
        <button id="photo-delete-point" type="button" disabled>Delete point</button>
        <button id="photo-simplify" type="button" disabled>Simplify outline</button>
        <button id="photo-undo" type="button" disabled>Undo outline change</button>
      </div>
      <p id="photo-edit-status" role="status">Select a handle to move or delete it.</p>
      <div class="photo-fit-preview">
        <canvas id="photo-rectified" aria-label="Rectified target photograph"></canvas>
        <svg id="photo-overlay" aria-label="Editable traced outline"></svg>
      </div>
      <button id="photo-retrace" type="button">Reset to automatic trace</button>
      <p id="photo-outline-status" role="status"></p>
      <label class="photo-fit-check"><input id="photo-confirm" type="checkbox" disabled> I checked the outline, width and height against the object with a ruler or calipers.</label>
    </div>
  </fieldset>
    <div class="photo-fit-actions photo-fit-stage-actions">
      <button id="photo-back-2" class="button button-dark" type="button">Back</button>
      <button id="photo-next-2" class="button button-dark" type="button" disabled>Next</button>
    </div>
  </section>

  <section id="photo-phase-3" class="photo-fit-panel" role="tabpanel" aria-labelledby="photo-stage-3" hidden>
    <iframe id="photo-customizer" title="OpenSCAD customizer for traced object"></iframe>
  </section>
  <p class="photo-fit-credit">Powered by <a href="https://github.com/Ranch-Hand-Robotics/babylon_ros">babylon_ros</a> and <a href="https://github.com/openscad/openscad">OpenSCAD</a>; marker detection by <a href="generated/photo-fit/ArUco-LICENSE.txt">js-aruco2 (MIT)</a>. OpenSCAD WASM was built by Ranch Hand Robotics and is GPL-2.0-or-later; <a href="generated/customizer/OpenSCAD-COPYING.txt">license</a> and <a href="https://github.com/Ranch-Hand-Robotics/openscad-wasm">runtime source</a>.</p>
</div>
<script src="generated/photo-fit/cv.js"></script>
<script src="generated/photo-fit/aruco.js"></script>
<script src="generated/customizer/jszip.js"></script>
<script type="module" src="js/photo-fit.js"></script>
