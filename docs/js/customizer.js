import { controlBoxExportParts, customizerVariables, defaultFormat, exportParts, matchingPurchaseItems, parameterLabel, previewColor, purchaseUrl, validateOutput } from './customizer-data.mjs';
import { safeUrl, manufacturingNote } from './gallery-data.mjs';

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
let busy = false;
let defaults;
let svgUrl;
let previewTimer;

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
  const tokens = panel.scadParts?.length ? panel.scadParts : [''];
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
  camera.attachControl(canvas, true);
  camera.minZ = 0.1;
  camera.wheelPrecision = 8;
  new B.HemisphericLight('light', new B.Vector3(0, 1, 0), scene);
  material = new B.StandardMaterial('panel', scene);
  material.backFaceCulling = false;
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

async function convert(values, format) {
  const result = await window.babylon_ros.convertOpenSCAD({
    scadContent: '', filename: 'model.scad', input: bundle.input,
    libraryFiles: bundle.files, exportFormat: format,
    parameterOverrides: values, timeout: 300000,
    openscadScriptUrl: window.__BABYLON_ROS_OPENSCAD_URL,
  });
  if (!result.success || !result.outputData) throw new Error(result.error || 'OpenSCAD conversion failed.');
  validateOutput(result.outputData, format);
  return result.outputData;
}

async function updatePreview() {
  const values = configuration();
  const selectedColor = previewColor(values, bundle.filamentColors);
  populateOtherItems(values);
  const format = defaultFormat(values.part || '', panel.scadAssets);
  report('Rendering preview with OpenSCAD in your browser...');
  const bytes = await convert(values, format);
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
    meshes = loaded.meshes;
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
      document.querySelector('#download-zip').focus();
    }
  }
}

async function downloadZip() {
  const values = configuration();
  let parts = partRows.filter(row => row.checkbox.checked)
    .map(row => ({ token: row.token, format: row.format.value }));
  if (panel.slug === 'makerstack_control_box') parts = controlBoxExportParts(parts, values);
  if (!parts.length) throw new Error('Select at least one part to download.');
  downloadProgressMessage.textContent = 'Starting OpenSCAD...';
  downloadProgress.showModal();
  const blob = await exportParts({
    parts, configuration: values, notices: bundle.notices, convert, zip: new window.JSZip(),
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
  report(`ZIP ready: ${parts.length} part${parts.length === 1 ? '' : 's'} rendered on your device.`);
}

async function initialize() {
  try {
    const slug = new URLSearchParams(location.search).get('panel');
    if (!slug) throw new Error('Choose an OpenSCAD design from the gallery to customize.');
    const [catalog, models] = await Promise.all([
      requestJson('gallery.json'), requestJson('generated/customizer/models.json'),
    ]);
    panel = catalog.panels.find(item => item.slug === slug);
    if (!panel?.scadFile) throw new Error('This design has no OpenSCAD source. Choose another design in the gallery.');
    if (!Object.hasOwn(models, slug)) throw new Error('This OpenSCAD design is not packaged for browser rendering. Use its source files in desktop OpenSCAD.');
    document.querySelector('#model-title').textContent = panel.title || panel.slug;
    document.querySelector('#model-description').textContent = panel.description || '';
    const source = document.querySelector('#model-source');
    source.href = safeUrl(panel.panel_url, 'gallery.html', location.href);
    source.hidden = false;
    bundle = await requestJson(`generated/customizer/${models[slug]}`);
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
      previewTimer = setTimeout(() => void run(updatePreview), 400);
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
