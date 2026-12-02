const printHeight = 48; // Fit inside the 50 printable dots on 9 mm TZe tape.
const inset = 2;
const maxLineWidth = 2800;
const graphemes = new Intl.Segmenter('ko', { granularity: 'grapheme' });

// Browsers encode canvas PNGs at 96 dpi. Include the tape printer's
// resolution so apps that read PNG density can place the image at print size.
async function setPrintResolution(blob, scale) {
  const dotsPerMeter = Math.round(180 * scale / 0.0254);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const density = new Uint8Array(21);
  const data = new DataView(density.buffer);
  data.setUint32(0, 9);
  density.set([112, 72, 89, 115], 4); // pHYs
  data.setUint32(8, dotsPerMeter);
  data.setUint32(12, dotsPerMeter);
  density[16] = 1;
  let crc = -1;
  for (const byte of density.subarray(4, 17)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  data.setUint32(17, ~crc);

  const view = new DataView(bytes.buffer);
  const chunks = [bytes.subarray(0, 33), density]; // signature and IHDR
  for (let offset = 33; offset < bytes.length;) {
    const end = offset + view.getUint32(offset) + 12;
    if (view.getUint32(offset + 4) !== 0x70485973) chunks.push(bytes.subarray(offset, end));
    offset = end;
  }
  return new Blob(chunks, { type: 'image/png' });
}

function layOutStrips(context, story, photoWidth, lineWidth) {
  const strips = [];
  let strip = { items: [], width: 0 };
  function finishStrip() {
    if (strip.items.length) strips.push(strip);
    strip = { items: [], width: 0 };
  }

  for (const node of story.childNodes) {
    if (node.nodeType === Node.ELEMENT_NODE && node.matches('.inline-object')) {
      if (strip.width + photoWidth > lineWidth) finishStrip();
      strip.items.push({ x: strip.width });
      strip.width += photoWidth;
      continue;
    }
    if (node.nodeType !== Node.TEXT_NODE) continue;
    const body = node.data.replace(/[\t\n\r\f ]+/g, ' ');
    let run = '';
    for (const { segment } of graphemes.segment(body)) {
      if (!run && !strip.width && segment === ' ') continue;
      if (run && strip.width + context.measureText(run + segment).width > lineWidth) {
        strip.items.push({ x: strip.width, text: run.trimEnd() });
        strip.width += context.measureText(run.trimEnd()).width;
        finishStrip();
        run = segment.trimStart();
      } else {
        run += segment;
      }
    }
    if (run) {
      strip.items.push({ x: strip.width, text: run });
      strip.width += context.measureText(run).width;
    }
  }
  finishStrip();
  return strips;
}

export async function makeTapeLabels(entry, article, rowsPerLabel = 1) {
  const story = article.querySelector('p');
  const photo = story.querySelector('.inline-object img');
  const style = getComputedStyle(story);
  const fontSize = rowsPerLabel === 2 ? 20 : 40;
  const rowHeight = printHeight / rowsPerLabel;
  const photoWidth = rowsPerLabel === 2 ? 24 : 48;
  const font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
  photo.loading = 'eager';
  await Promise.all([photo.decode(), document.fonts.ready]);

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  function setTextStyle() {
    context.font = font;
    context.letterSpacing = rowsPerLabel === 2 ? '-0.5px' : '-1px';
    context.fillStyle = style.color;
    context.textBaseline = 'alphabetic';
  }
  setTextStyle();
  let lineWidth = maxLineWidth;
  if (rowsPerLabel === 2) {
    const totalWidth = Array.from(story.childNodes).reduce((width, node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        return width + context.measureText(node.data.replace(/[\t\n\r\f ]+/g, ' ')).width;
      }
      return width + (node.nodeType === Node.ELEMENT_NODE && node.matches('.inline-object') ? photoWidth : 0);
    }, 0);
    lineWidth = Math.min(maxLineWidth, Math.ceil(totalWidth / 2) + fontSize);
  }
  const strips = layOutStrips(context, story, photoWidth, lineWidth);
  const base = ('DearMy-' + entry.name).replace(/[\\/:*?"<>|\p{Cc}]/gu, '-').slice(0, 90);

  const imageScale = Math.min(photoWidth / photo.naturalWidth, (rowHeight - 2 * inset) / photo.naturalHeight);
  const w = photo.naturalWidth * imageScale;
  const h = photo.naturalHeight * imageScale;
  const labels = [];
  for (let index = 0; index < strips.length; index += rowsPerLabel) {
    const rows = strips.slice(index, index + rowsPerLabel);
    const width = Math.max(72, Math.ceil(Math.max(...rows.map(row => row.width))) + 2 * inset);
    const scale = Math.min(8, Math.floor(8192 / width));
    canvas.width = width * scale;
    canvas.height = printHeight * scale;
    context.scale(scale, scale);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, printHeight);
    setTextStyle();
    context.imageSmoothingQuality = 'high';
    const { actualBoundingBoxAscent, actualBoundingBoxDescent } = context.measureText('한글Ag');
    const baselineOffset = (actualBoundingBoxAscent - actualBoundingBoxDescent) / 2;
    rows.forEach((row, index) => {
      const center = (printHeight - rows.length * rowHeight) / 2 + (index + 0.5) * rowHeight;
      for (const item of row.items) {
        if (item.text !== undefined) context.fillText(item.text, inset + item.x, center + baselineOffset);
        else context.drawImage(photo, inset + item.x + (photoWidth - w) / 2, center - h / 2, w, h);
      }
    });
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(new Error('PNG export failed')), 'image/png');
    });
    const suffix = strips.length > rowsPerLabel ? '-' + (index / rowsPerLabel + 1) : '';
    labels.push({
      blob: await setPrintResolution(blob, scale),
      name: base + '-9mm-large' + suffix + '.png',
      widthMM: Math.floor(width * 25.4 / 180),
    });
  }
  return labels;
}
