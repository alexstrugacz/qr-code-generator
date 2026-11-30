import jsQR from 'jsqr';
import QRCodeStyling from 'qr-code-styling';

export const DESIGN_SIZE = 1200;
export const SAMPLE_URL = 'https://example.com/';

export function parseDestination(input) {
  const value = input.trim();
  if (!value) return '';

  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(value);
  const url = new URL(hasScheme ? value : 'https://' + value);
  const isWebsite = url.protocol === 'https:' || url.protocol === 'http:';
  const hasHost = hasScheme || url.hostname.includes('.')
    || url.hostname === 'localhost' || url.hostname.startsWith('[');

  if (!isWebsite || !hasHost || url.username || url.password || /[\s\\]/.test(value)) {
    throw new Error('Enter a valid HTTP or HTTPS website URL.');
  }

  return url.href;
}

export async function createSvg({ destination, pattern, foreground, background, logo }) {
  // 166 px accommodates a four-module quiet zone even for a 21-module code.
  const code = new QRCodeStyling({
    type: 'svg',
    width: DESIGN_SIZE,
    height: DESIGN_SIZE,
    margin: 166,
    data: destination,
    image: logo || undefined,
    qrOptions: { errorCorrectionLevel: 'H', mode: 'Byte' },
    dotsOptions: { type: pattern, color: foreground },
    cornersSquareOptions: { type: 'square', color: foreground },
    cornersDotOptions: { type: 'square', color: foreground },
    backgroundOptions: { color: background },
    // The image is already a self-contained data URL from the local canvas.
    imageOptions: { saveAsBlob: false, hideBackgroundDots: true, imageSize: 0.27, margin: 6 },
  });

  const svg = await code.getRawData('svg');
  if (!svg) throw new Error('The QR image could not be generated.');
  return svg;
}

export async function sizeSvg(svg, size) {
  if (size === DESIGN_SIZE) return svg;
  const document = new DOMParser().parseFromString(await svg.text(), 'image/svg+xml');
  const image = document.documentElement;
  if (image.localName !== 'svg') throw new Error('The SVG could not be read.');
  image.setAttribute('width', String(size));
  image.setAttribute('height', String(size));
  return new Blob([new XMLSerializer().serializeToString(image)], { type: 'image/svg+xml' });
}

export async function rasterize(svg, size) {
  const url = URL.createObjectURL(svg);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    canvas.getContext('2d').drawImage(image, 0, 0, size, size);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function scansAs(svg, size, destination) {
  const canvas = await rasterize(svg, size);
  const pixels = canvas.getContext('2d').getImageData(0, 0, size, size);
  return jsQR(pixels.data, size, size, { inversionAttempts: 'dontInvert' })?.data === destination;
}

export function hasContrast(foreground, background) {
  function luminance(hex) {
    const [red, green, blue] = hex.slice(1).match(/../g).map(channel => {
      const value = Number.parseInt(channel, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }

  return (luminance(background) + 0.05) / (luminance(foreground) + 0.05) >= 4.5;
}

export async function readLogo(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a PNG, JPEG, or WebP image.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Choose an image that is 5 MB or smaller.');
  }

  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('This image could not be opened. Choose another file.');
  }

  try {
    const scale = Math.min(1, 256 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    image.close();
  }
}
