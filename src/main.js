import './styles.css';
import {
  DESIGN_SIZE, SAMPLE_URL, createSvg, hasContrast, parseDestination, rasterize, readLogo, scansAs, sizeSvg,
} from './qr.js';

const editor = document.querySelector('#editor');
const urlInput = document.querySelector('#destination');
const foreground = document.querySelector('#foreground');
const background = document.querySelector('#background');
const sizeInput = document.querySelector('#export-size');
const fileInput = document.querySelector('#logo');
const removeLogo = document.querySelector('#remove-logo');
const logoName = document.querySelector('#logo-name');
const preview = document.querySelector('#qr-image');
const previewStatus = document.querySelector('#preview-status');
const encodedUrl = document.querySelector('#encoded-url');
const pngButton = document.querySelector('#download-png');
const svgButton = document.querySelector('#download-svg');

let logo = '';
let logoLoading = false;
let logoRevision = 0;
let previewUrl = '';
let design;
let readyExport;
let exporting = false;
let renderRevision = 0;
let renderTimer;

function message(id, text, isError = false) {
  const field = document.getElementById(id);
  field.textContent = text;
  field.dataset.error = String(isError);
}

function status(state, text) {
  previewStatus.dataset.state = state;
  previewStatus.textContent = text;
}

function updateDownloads() {
  pngButton.disabled = svgButton.disabled = !readyExport || exporting;
}

function showImage(svg, sample) {
  const previous = previewUrl;
  previewUrl = svg ? URL.createObjectURL(svg) : '';
  preview.hidden = !previewUrl;
  if (previewUrl) {
    preview.src = previewUrl;
    preview.alt = sample ? 'Example QR code' : 'Generated QR code';
  } else {
    preview.removeAttribute('src');
  }
  if (previous) URL.revokeObjectURL(previous);
}

function scheduleRender(delay = 120) {
  const revision = ++renderRevision;
  clearTimeout(renderTimer);
  readyExport = undefined;
  updateDownloads();
  message('download-message', '');
  message('scan-message', '');
  status('checking', 'Updating');
  renderTimer = setTimeout(() => render(revision), delay);
}

async function render(revision) {
  let destination;
  try {
    destination = parseDestination(urlInput.value);
    urlInput.removeAttribute('aria-invalid');
    message('url-message', '');
  } catch {
    urlInput.setAttribute('aria-invalid', 'true');
    message('url-message', 'Enter a valid HTTP or HTTPS website URL.', true);
    encodedUrl.textContent = 'Enter a valid link to make your code.';
    showImage(null);
    status('error', 'Invalid link');
    return;
  }

  const size = sizeInput.valueAsNumber;
  const validSize = sizeInput.validity.valid && Number.isInteger(size);
  sizeInput.setAttribute('aria-invalid', String(!validSize));
  message('size-message', validSize ? 'Width and height · 128–4096 px' : 'Enter a whole number from 128 to 4096.', !validSize);

  encodedUrl.textContent = destination || 'Enter a link to make your code.';
  const options = {
    destination: destination || SAMPLE_URL,
    pattern: editor.elements.pattern.value,
    foreground: foreground.value,
    background: background.value,
    logo,
  };
  const key = JSON.stringify(options);

  try {
    if (design?.key !== key) {
      const svg = await createSvg(options);
      if (revision !== renderRevision) return;
      design = { key, svg };
      showImage(svg, !destination);
    } else if (preview.hidden) {
      showImage(design.svg, !destination);
    }
    preview.alt = destination ? 'Generated QR code' : 'Example QR code';

    if (!destination) {
      status('sample', 'Example');
      return;
    }
    if (logoLoading || !validSize) {
      status('checking', logoLoading ? 'Reading image' : 'Choose a size');
      return;
    }
    if (!hasContrast(options.foreground, options.background)) {
      status('error', 'Low contrast');
      message('scan-message', 'Choose a darker foreground and a lighter background.', true);
      return;
    }

    status('checking', 'Checking scan');
    const { svg } = design;
    const fullScan = design.fullScan ?? await scansAs(svg, DESIGN_SIZE, destination);
    if (revision !== renderRevision) return;
    design.fullScan = fullScan;
    const sizeScan = fullScan && (size >= DESIGN_SIZE || await scansAs(svg, size, destination));
    if (revision !== renderRevision) return;

    if (!sizeScan) {
      status('error', 'Scan failed');
      message('scan-message', fullScan
        ? 'Increase the export size so the code can be read.'
        : 'Try the square pattern, increase contrast, or remove the logo.', true);
      return;
    }

    readyExport = { svg, size, hostname: new URL(destination).hostname };
    status('ready', 'Scan checked');
    updateDownloads();
  } catch {
    if (revision !== renderRevision) return;
    showImage(null);
    status('error', 'Could not generate');
    message('scan-message', 'Try a shorter link or remove the logo and try again.', true);
  }
}

async function download(format) {
  if (!readyExport || exporting) return;
  const current = readyExport;
  exporting = true;
  message('download-message', '');
  updateDownloads();

  try {
    let blob;
    if (format === 'svg') {
      blob = await sizeSvg(current.svg, current.size);
    } else {
      const canvas = await rasterize(current.svg, current.size);
      blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    }
    if (current !== readyExport) return;
    if (!blob) throw new Error('The download could not be created.');

    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    const name = current.hostname.replace(/[^a-z\d.-]+/gi, '-');
    link.download = `${name}-qr-${current.size}.${format}`;
    document.body.append(link);
    link.click();
    link.remove();
    const downloadUrl = link.href;
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 10000);
  } catch {
    if (current === readyExport) {
      message('download-message', 'The download failed. Please try again.', true);
    }
  } finally {
    exporting = false;
    updateDownloads();
  }
}

editor.addEventListener('submit', event => {
  event.preventDefault();
  scheduleRender(0);
});

editor.addEventListener('input', event => {
  if (event.target === fileInput) return;
  if (event.target === foreground || event.target === background) {
    document.querySelector(`#${event.target.id}-value`).textContent = event.target.value.toUpperCase();
  }
  scheduleRender();
});

document.querySelector('#example').addEventListener('click', () => {
  urlInput.value = SAMPLE_URL;
  scheduleRender(0);
  urlInput.focus();
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;

  const revision = ++logoRevision;
  logo = '';
  logoLoading = true;
  logoName.textContent = file.name;
  removeLogo.hidden = false;
  message('logo-message', '');
  scheduleRender(0);

  try {
    const data = await readLogo(file);
    if (revision === logoRevision) logo = data;
  } catch (error) {
    if (revision !== logoRevision) return;
    fileInput.value = '';
    logoName.textContent = 'PNG, JPEG, or WebP';
    removeLogo.hidden = true;
    message('logo-message', error.message, true);
  } finally {
    if (revision === logoRevision) {
      logoLoading = false;
      scheduleRender(0);
    }
  }
});

removeLogo.addEventListener('click', () => {
  ++logoRevision;
  logo = '';
  logoLoading = false;
  fileInput.value = '';
  logoName.textContent = 'PNG, JPEG, or WebP';
  removeLogo.hidden = true;
  message('logo-message', '');
  fileInput.focus();
  scheduleRender(0);
});

pngButton.addEventListener('click', () => download('png'));
svgButton.addEventListener('click', () => download('svg'));
scheduleRender(0);
