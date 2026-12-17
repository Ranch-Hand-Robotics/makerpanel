import { controlBoxExportParts, customizerVariables, defaultFormat, exportParts, matchingPurchaseItems, parameterLabel, previewColor, purchaseUrl, validateOutput } from './customizer-data.mjs';
import { safeUrl, manufacturingNote } from './gallery-data.mjs';
import { photoProjectBundle, photoProjectKey, photoSourceFiles, sharePanelUrl } from './photo-fit-project.mjs';
import { photoExportParts, planPrint } from './photo-fit-scad.mjs';

const status = document.querySelector('#customizer-status');
const form = document.querySelector('#customizer-form');
const fields = document.querySelector('#customizer-fields');
const downloadFields = document.querySelector('#customizer-download-fields');
const previewButtons = [document.querySelector('#update-preview'), document.querySelector('#reset-parameters')];
const cameraControls = document.querySelectorAll('.customizer-camera');
const controls = document.querySelector('#parameter-controls');
const downloads = document.querySelector('#download-parts');
const previewViewport = document.querySelector('#preview-viewport');
const previewProgress = document.querySelector('#preview-progress');
const downloadProgress = document.querySelector('#download-progress');
const downloadProgressMessage = document.querySelector('#download-progress-message');
downloadProgress.addEventListener('cancel', event => event.preventDefault());
const readers = new Map();
const partRows = [];
const defaultCameraAlpha = -Math.PI / 2;
const defaultCameraBeta = Math.PI / 3;
let bundle;
let panel;
let engine;
let scene;
let camera;
let material;
let previewColorHex;
let meshes = [];
let debugMeshes = [];
let debugMaterial;
let busy = false;
let defaults;
let svgUrl;
let previewTimer;
let photoProject;

function outputFormat(values) {
  return defaultFormat(values.part || '', panel.scadAssets);
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function report(message, error = false) {
  status.textContent = message;
  status.dataset.error = String(error);
  status.hidden = !message;
}

async function requestJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load ${url}: HTTP ${response.status}`);
  return response.json();
}

function addControl(variable, container) {
  const label = element('label', parameterLabel(variable));
  label.className = 'customizer-field';
  const input = element(variable.options?.length ? 'select' : 'input');
  input.name = variable.name;
  input.title = variable.name;
  if (variable.options?.length) {
    variable.options.forEach((option, index) => {
      const node = element('option', option.label || String(option.value));
      node.value = String(index);
      input.append(node);
    });
    const index = variable.options.findIndex(option => option.value === variable.defaultValue);
    input.value = String(index < 0 ? 0 : index);
  } else {
    input.type = variable.valueType === 'boolean' ? 'checkbox'
      : variable.valueType === 'number' ? 'number' : 'text';
    if (input.type === 'checkbox') input.checked = variable.defaultValue;
    else input.value = Array.isArray(variable.defaultValue)
      ? JSON.stringify(variable.defaultValue) : String(variable.defaultValue);
    if (input.type === 'number') input.step = variable.range?.step || 'any';
    if (variable.range?.min !== undefined) input.min = variable.range.min;
    if (variable.range?.max !== undefined) input.max = variable.range.max;
    if (variable.maxLength) input.maxLength = variable.maxLength;
    if (variable.valueType === 'vector') {
      input.addEventListener('input', () => input.setCustomValidity(''));
    }
  }
  label.append(input);
  container.append(label);
  readers.set(variable.name, () => {
    if (variable.options?.length) return variable.options[Number(input.value)].value;
    if (variable.valueType === 'boolean') return input.checked;
    if (variable.valueType === 'number') return input.valueAsNumber;
    if (variable.valueType === 'vector') {
      try {
        const value = JSON.parse(input.value);
        if (!Array.isArray(value) || value.length !== variable.defaultValue.length ||
            !value.every(item => typeof item === 'number' && Number.isFinite(item))) {
          throw new Error('Invalid vector');
        }
        return value;
      } catch {
        input.setCustomValidity('Enter a numeric vector, for example [10, 20, 30].');
        input.reportValidity();
        throw new Error(`Enter a valid numeric vector for ${variable.name}.`);
      }
    }
    return input.value;
  });
}

function configuration() {
  if (!form.reportValidity()) throw new Error('Check the highlighted parameter values.');
  return Object.fromEntries([...readers].map(([name, read]) => [name, read()]));
}

function populateParameters(variables) {
  controls.replaceChildren();
  readers.clear();
  const groups = new Map();
  for (const variable of variables.filter(variable => !variable.hidden)) {
    if (!groups.has(variable.tab)) {
      const group = element('details');
      group.open = true;
      group.className = 'customizer-group';
      group.append(element('summary', variable.tab));
      controls.append(group);
      groups.set(variable.tab, group);
    }
    addControl(variable, groups.get(variable.tab));
  }
  if (!readers.has('part') && panel.scadParts?.length) {
    addControl({
      name: 'part', valueType: 'string', defaultValue: panel.scadParts[0],
      options: panel.scadParts.map(value => ({ value })),
    }, controls);
  }
}

function populateParts() {
  const note = document.querySelector('#manufacturing-note');
  const text = manufacturingNote(panel);
  note.querySelector('span').textContent = text;
  note.hidden = !text;
  const tokens = photoProject
    ? defaults.find(variable => variable.name === 'part')?.options?.map(option => String(option.value))
    : panel.scadParts?.length ? panel.scadParts : [''];
  if (!tokens?.length) throw new Error('The design has no printable part options.');
  for (const token of tokens) {
    const row = element('div');
    row.className = 'customizer-part';
    const label = element('label');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.setAttribute('form', form.id);
    checkbox.checked = !/(?:^assembly$|^exploded$|_assembly$|_preview$)/.test(token);
    if (panel.slug === 'makerstack_control_box') {
      checkbox.checked = ['base_MxN', 'tier_MxN', 'joint'].includes(token);
    }
    label.append(checkbox, element('span', token || 'Complete model'));
    const format = element('select');
    format.setAttribute('form', form.id);
    format.setAttribute('aria-label', `Output format for ${token || 'complete model'}`);
    for (const value of ['stl', 'svg']) {
      const option = element('option', value.toUpperCase());
      option.value = value;
      format.append(option);
    }
    format.value = defaultFormat(token, panel.scadAssets);
    row.append(label, format);
    downloads.append(row);
    partRows.push({ token, checkbox, format });
  }
}

function applyTheme() {
  const style = getComputedStyle(document.documentElement);
  scene.clearColor = window.BABYLON.Color4.FromHexString(`${style.getPropertyValue('--surface').trim()}ff`);
  material.diffuseColor = window.BABYLON.Color3.FromHexString(previewColorHex || style.getPropertyValue('--accent-dark').trim());
  if (debugMaterial) debugMaterial.diffuseColor = window.BABYLON.Color3.FromHexString(style.getPropertyValue('--accent-dark').trim());
}

function populateOtherItems(values) {
  const items = matchingPurchaseItems(panel.otherItemsNeeded || [], values);
  const list = document.querySelector('#other-items-list');
  list.replaceChildren();
  for (const item of items) {
    if (!item || typeof item.name !== 'string' || !item.name.trim()) {
      throw new Error('Other items needed must include an item name.');
    }
    const row = element('li');
    const link = element('a', item.name);
    link.href = purchaseUrl(item.url);
    link.target = '_blank';
    link.rel = 'sponsored noopener noreferrer';
    row.append(link);
    if (item.quantity !== undefined) row.append(element('span', ` / Quantity: ${item.quantity}`));
    if (item.notes) row.append(element('small', item.notes));
    list.append(row);
  }
  document.querySelector('#other-items-needed').hidden = !items.length;
}

function createPreview() {
  const B = window.BABYLON;
  const canvas = document.querySelector('#renderCanvas');
  engine = new B.Engine(canvas, true);
  scene = new B.Scene(engine);
  camera = new B.ArcRotateCamera('camera', defaultCameraAlpha, defaultCameraBeta, 250, B.Vector3.Zero(), scene);
  camera.attachControl(canvas, false);
  camera.minZ = 0.1;
  camera.wheelDeltaPercentage = 0.02;
  camera.useNaturalPinchZoom = true;
  new B.HemisphericLight('light', new B.Vector3(0, 1, 0), scene);
  material = new B.StandardMaterial('panel', scene);
  material.backFaceCulling = false;
  if (photoProject) {
    debugMaterial = new B.StandardMaterial('traced-object-debug', scene);
    debugMaterial.alpha = 0.3;
    debugMaterial.backFaceCulling = false;
  }
  applyTheme();
  new MutationObserver(applyTheme).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-theme'],
  });
  engine.runRenderLoop(() => scene.render());
  new ResizeObserver(() => engine.resize()).observe(canvas);
  document.querySelector('#reset-camera').addEventListener('click', resetView);
  window.addEventListener('pagehide', () => {
    if (svgUrl) URL.revokeObjectURL(svgUrl);
    engine.dispose();
  }, { once: true });
}

function frameModel() {
  if (!meshes.length) return;
  const B = window.BABYLON;
  const { min, max } = B.Mesh.MinMax(meshes);
  const size = max.subtract(min).length();
  camera.setTarget(min.add(max).scale(0.5));
  camera.radius = Math.max(size * 1.4, 5);
  camera.lowerRadiusLimit = Math.max(size * 0.05, 0.5);
  camera.upperRadiusLimit = Math.max(size * 10, 50);
  camera.maxZ = Math.max(size * 20, 1000);
}

function resetView() {
  frameModel();
  camera.alpha = defaultCameraAlpha;
  camera.beta = defaultCameraBeta;
  camera.inertialAlphaOffset = 0;
  camera.inertialBetaOffset = 0;
  camera.inertialRadiusOffset = 0;
  camera.inertialPanningX = 0;
  camera.inertialPanningY = 0;
}

async function convert(values, format, { allowEmpty = false } = {}) {
  if (photoProject) planPrint(photoProject.outline, values);
  const result = await window.babylon_ros.convertOpenSCAD({
    scadContent: '', filename: 'model.scad', input: bundle.input,
    libraryFiles: bundle.files, exportFormat: format,
    parameterOverrides: values, timeout: 300000, allowEmpty,
    openscadScriptUrl: window.__BABYLON_ROS_OPENSCAD_URL,
  });
  if (allowEmpty && result.success && result.empty) return null;
  if (!result.success || !result.outputData) throw new Error(result.error || 'OpenSCAD conversion failed.');
  validateOutput(result.outputData, format);
  return result.outputData;
}

async function updatePreview() {
  const values = configuration();
  const selectedColor = previewColor(values, bundle.filamentColors);
  populateOtherItems(values);
  const format = outputFormat(values);
  report('');
  const bytes = await convert(values, format);
  // STL omits OpenSCAD background (%) geometry; render that preview layer separately.
  const debugBytes = photoProject && values.show_object && values.part === 'assembly'
    ? await convert({ ...values, outline_debug_only: true }, 'stl') : null;
  const image = document.querySelector('#svg-preview');
  const canvas = document.querySelector('#renderCanvas');
  if (format === 'svg') {
    if (svgUrl) URL.revokeObjectURL(svgUrl);
    svgUrl = URL.createObjectURL(new Blob([bytes], { type: 'image/svg+xml' }));
    image.src = svgUrl;
    image.hidden = false;
    canvas.hidden = true;
    cameraControls.forEach(control => { control.hidden = true; });
    report('');
    return;
  }
  const url = URL.createObjectURL(new Blob([bytes]));
  try {
    const loaded = await window.BABYLON.SceneLoader.ImportMeshAsync('', '', url, scene, undefined, '.stl');
    for (const mesh of meshes) mesh.dispose();
    for (const mesh of debugMeshes) mesh.dispose();
    debugMeshes = [];
    meshes = loaded.meshes;
    if (debugBytes) {
      const debugUrl = URL.createObjectURL(new Blob([debugBytes]));
      try {
        const debug = await window.BABYLON.SceneLoader.ImportMeshAsync('', '', debugUrl, scene, undefined, '.stl');
        debugMeshes = debug.meshes;
        for (const mesh of debugMeshes) {
          mesh.material = debugMaterial;
          mesh.isPickable = false;
        }
      } finally {
        URL.revokeObjectURL(debugUrl);
      }
    }
    previewColorHex = selectedColor;
    applyTheme();
    for (const mesh of meshes) mesh.material = material;
    image.hidden = true;
    canvas.hidden = false;
    cameraControls.forEach(control => { control.hidden = false; });
    engine.resize();
    frameModel();
  } finally {
    URL.revokeObjectURL(url);
  }
  report('');
}

async function run(action) {
  if (busy) return;
  clearTimeout(previewTimer);
  busy = true;
  const previewing = action === updatePreview;
  const focusedControl = previewing && controls.contains(document.activeElement) ? document.activeElement : null;
  if (previewing) {
    previewViewport.setAttribute('aria-busy', 'true');
    previewProgress.hidden = false;
  }
  try {
    const pending = action();
    fields.disabled = true;
    downloadFields.disabled = true;
    previewButtons.forEach(button => { button.disabled = true; });
    await pending;
  } catch (error) {
    console.error('MakerPanel customizer:', error);
    report(error.message || String(error), true);
  } finally {
    busy = false;
    fields.disabled = false;
    downloadFields.disabled = false;
    previewButtons.forEach(button => { button.disabled = false; });
    if (previewing) {
      previewViewport.setAttribute('aria-busy', 'false');
      previewProgress.hidden = true;
      focusedControl?.focus({ preventScroll: true });
    }
    if (downloadProgress.open) {
      downloadProgress.close();
      document.querySelector(photoProject ? '#photo-download-parts' : '#download-zip').focus();
    }
  }
}

async function downloadZip() {
  const values = configuration();
  let parts = partRows.filter(row => row.checkbox.checked)
    .map(row => ({ token: row.token, format: row.format.value }));
  if (panel.slug === 'makerstack_control_box') parts = controlBoxExportParts(parts, values);
  if (photoProject) parts = photoExportParts(parts, photoProject.outline, values);
  if (!parts.length) throw new Error('Select at least one part to download.');
  downloadProgressMessage.textContent = 'Starting OpenSCAD...';
  downloadProgress.showModal();
  const zip = new window.JSZip();
  if (photoProject) {
    for (const [name, content] of Object.entries(photoSourceFiles(bundle, values))) zip.file(name, content);
  }
  const blob = await exportParts({
    parts, configuration: values, notices: bundle.notices, convert, zip,
    onProgress: message => {
      downloadProgressMessage.textContent = message;
      report(message);
    },
  });
  const url = URL.createObjectURL(blob);
  const link = element('a');
  link.href = url;
  link.download = `${panel.slug}-parts.zip`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  report(photoProject ? 'ZIP ready: printable parts, editable OpenSCAD and traced SVG saved with your settings.'
    : `ZIP ready: ${parts.length} part${parts.length === 1 ? '' : 's'} rendered on your device.`);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = element('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function downloadPhotoSvg() {
  downloadBlob(new Blob([bundle.svg], { type: 'image/svg+xml' }), 'traced-object.svg');
}

async function svgPreview() {
  const url = URL.createObjectURL(new Blob([bundle.svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 800;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Cannot create an SVG preview image in this browser.');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const scale = 720 / Math.max(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    context.drawImage(image, (800 - width) / 2, (800 - height) / 2, width, height);
    return await new Promise((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error('Cannot encode the SVG preview as PNG.')), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function sharePhoto(values) {
  report('Preparing the SVG and PNG preview bundle...');
  const zip = new window.JSZip();
  const sources = photoSourceFiles(bundle, values);
  for (const [name, content] of Object.entries(sources)) zip.file(name, content);
  zip.file('settings.json', JSON.stringify({ configuration: values }, null, 2));
  zip.file('svg-preview.png', new Uint8Array(await (await svgPreview()).arrayBuffer()));
  zip.file('customizer-preset.json', JSON.stringify({
    fileFormatVersion: '1',
    parameterSets: { 'Shared panel': Object.fromEntries(Object.entries(values).map(([name, value]) => [name, String(value)])) },
  }, null, 2));
  zip.file('ATTRIBUTION.txt', bundle.notices);
  zip.file('README.txt', `${sources['README.txt']}\nsettings.json records the browser settings; customizer-preset.json also provides an optional Shared panel preset.\nEnter Panel Name and an optional purchase link in the Submit a Panel Design GitHub issue form. State the creator, design license, and listing content license or permission, and confirm publication permission.\nsvg-preview.png is a reference trace of the SVG, not the original photo or an automatic gallery cover.\nAttach this ZIP to the issue for maintainer review. You may attach svg-preview.png under Design attachments as a reference. Supply a finished-panel Cover image if desired; otherwise CI renders the OpenSCAD assembly from the ZIP. GitHub new-issue links cannot upload files automatically.\n`);
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  downloadBlob(blob, 'makerpanel-photo-design.zip');
  report('SVG bundle downloaded. Attach the ZIP to the GitHub issue; CI renders a cover unless you upload one. The SVG preview is optional reference material.');
}

async function loadPhotoDesign(id) {
  const saved = sessionStorage.getItem(photoProjectKey(id));
  if (!saved) throw new Error('The photo project is no longer available in this tab. Return to Photo to panel and open the customizer again.');
  photoProject = JSON.parse(saved);
  bundle = await photoProjectBundle(photoProject, async name => {
    const response = await fetch(`generated/photo-fit/${name}`);
    if (!response.ok) throw new Error(`Could not load ${name}: HTTP ${response.status}`);
    return response.text();
  });
  panel = { slug: 'photo-fit', title: 'Customize your photo-fit clamshell', description: 'A photo-fit MakerPanel with your SVG-shaped cavity, adjustable object thickness and an upper retaining lip.' };
  if (new URLSearchParams(location.search).get('embedded') === '1' && window.parent !== window) {
    document.documentElement.classList.add('customizer-embedded');
    const reportHeight = () => window.parent.postMessage({
      type: 'makerpanel-customizer-height', height: Math.ceil(document.body.getBoundingClientRect().height),
    }, location.origin);
    const observer = new ResizeObserver(reportHeight);
    observer.observe(document.body);
    reportHeight();
    window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
  }
  for (const id of ['standard-download-parts', 'download-zip', 'standard-download-help']) {
    document.getElementById(id).hidden = true;
  }
  document.querySelector('#photo-downloads').hidden = false;
  document.querySelector('#photo-download-parts').addEventListener('click', () => void run(downloadZip));
  document.querySelector('#photo-download-svg').addEventListener('click', () => void run(downloadPhotoSvg));
  document.querySelector('#photo-share').addEventListener('click', event => {
    if (busy) {
      event.preventDefault();
      return;
    }
    try {
      const values = configuration();
      event.currentTarget.href = sharePanelUrl(values);
      void run(() => sharePhoto(values));
    } catch (error) {
      event.preventDefault();
      console.error('MakerPanel sharing:', error);
      report(error.message || String(error), true);
    }
  });
}

async function initialize() {
  try {
    const params = new URLSearchParams(location.search);
    const slug = params.get('panel');
    if (params.has('photo')) {
      await loadPhotoDesign(params.get('photo'));
    } else {
      if (!slug) throw new Error('Choose an OpenSCAD design from the gallery to customize.');
      const [catalog, models] = await Promise.all([
        requestJson('gallery.json'), requestJson('generated/customizer/models.json'),
      ]);
      panel = catalog.panels.find(item => item.slug === slug);
      if (!panel?.scadFile) throw new Error('This design has no OpenSCAD source. Choose another design in the gallery.');
      if (!Object.hasOwn(models, slug)) throw new Error('This OpenSCAD design is not packaged for browser rendering. Use its source files in desktop OpenSCAD.');
      const source = document.querySelector('#model-source');
      source.href = safeUrl(panel.panel_url, 'gallery.html', location.href);
      source.hidden = false;
      bundle = await requestJson(`generated/customizer/${models[slug]}`);
    }
    document.querySelector('#model-title').textContent = panel.title || panel.slug;
    document.querySelector('#model-description').textContent = panel.description || '';
    if (!window.babylon_ros?.convertOpenSCAD || !window.BABYLON || !window.JSZip) {
      throw new Error('The browser runtime could not load. Reload the page or use desktop OpenSCAD.');
    }
    const text = new TextDecoder().decode(Uint8Array.from(atob(bundle.files[bundle.input]), char => char.charCodeAt(0)));
    const parsed = window.babylon_ros.parseOpenSCADCustomizer(text);
    defaults = customizerVariables(parsed.variables, text);
    populateParameters(defaults);
    populateOtherItems(configuration());
    populateParts();
    document.querySelector('#customizer-workspace').hidden = false;
    createPreview();
    controls.addEventListener('input', () => {
      if (busy) return;
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => void run(updatePreview), 1200);
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      void run(updatePreview);
    });
    document.querySelector('#download-zip').addEventListener('click', () => void run(downloadZip));
    document.querySelector('#reset-parameters').addEventListener('click', () => {
      populateParameters(defaults);
      void run(updatePreview);
    });
    await run(updatePreview);
  } catch (error) {
    console.error('MakerPanel customizer initialization:', error);
    report(error.message || String(error), true);
  }
}

void initialize();
