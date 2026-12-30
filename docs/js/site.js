// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

/* Progressive enhancement: links and the assembly remain useful without JS. */
(() => {
  'use strict';
  const assembly = document.querySelector('[data-assembly]');
  const assemblyToggle = assembly?.querySelector('.assembly-toggle');
  if (assemblyToggle) {
    assemblyToggle.hidden = false;
    assemblyToggle.addEventListener('click', () => {
      const exploded = assembly.classList.toggle('is-exploded');
      assemblyToggle.setAttribute('aria-pressed', String(exploded));
      assemblyToggle.querySelector('[data-assembly-label]').textContent = exploded
        ? 'Assemble view' : 'Explode view';
      assembly.querySelector('#assembly-description').textContent = exploded
        ? 'Independent panels. Shared mounting rails.'
        : 'Different functions. One shared foundation.';
    });
  }
})();