const dotsPerMeter = 7087; // 180 dpi
const height = 48;
const inset = 2;
const photoWidth = 44;
const textStart = 51;
const longestLine = 2850;
const font = '700 19px Pretendard, "Apple SD Gothic Neo", sans-serif';

function wrap(context, text) {
  const chars = [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(text)]
    .map(({ segment }) => segment);
  const maxWidth = Math.min(longestLine, Math.ceil(context.measureText(text).width / 2) + 20);
  const lines = [];
  let line = '';
  for (const char of chars) {
    if (line && context.measureText(line + char).width > maxWidth) {
      const space = line.lastIndexOf(' ');
      if (space > line.length * .8) {
        lines.push(line.slice(0, space));
        line = line.slice(space + 1);
      } else {
        lines.push(line);
        line = '';
      }
    }
    if (line || char !== ' ') line += char;
  }
  if (line) lines.push(line);
  return lines;
}

// Browsers encode canvas PNGs at 96 dpi. Include the tape printer's
// resolution so apps that read PNG density can place the image at print size.
async function setPrintResolution(blob) {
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

async function renderPart(lines, photo) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  context.font = font;
  const width = Math.max(...lines.map(line => context.measureText(line).width));
  canvas.width = Math.max(175, Math.ceil(textStart + width + 8));
  canvas.height = height;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, height);

  const scale = Math.min(photoWidth / photo.naturalWidth, (height - 2 * inset) / photo.naturalHeight);
  const w = photo.naturalWidth * scale;
  const h = photo.naturalHeight * scale;
  context.filter = 'grayscale(100%) contrast(115%)';
  context.drawImage(photo, inset + (photoWidth - w) / 2, (height - h) / 2, w, h);
  context.filter = 'none';

  context.fillStyle = '#000';
  context.font = font;
  context.textBaseline = 'middle';
  lines.forEach((line, index) => context.fillText(line, textStart, lines.length === 1 ? 24 : 13 + index * 22));
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(result => result ? resolve(result) : reject(new Error('PNG export failed')), 'image/png');
  });
  return setPrintResolution(blob);
}

export async function makeTapeLabels(entry, article) {
  const photo = article.querySelector('.inline-object img');
  const labelText = [entry.name + ' · ' + entry.duration, entry.story].join('  /  ').replace(/\s+/g, ' ').trim();
  await Promise.all([photo.decode(), document.fonts.load(font, labelText)]);
  const context = document.createElement('canvas').getContext('2d');
  context.font = font;
  const lines = wrap(context, labelText);
  const base = ('DearMy-' + entry.name).replace(/[\\/:*?"<>|\p{Cc}]/gu, '-').slice(0, 90);
  const labels = [];
  for (let i = 0; i < lines.length; i += 2) {
    const suffix = lines.length > 2 ? '-' + (i / 2 + 1) : '';
    labels.push({
      blob: await renderPart(lines.slice(i, i + 2), photo),
      name: base + '-9mm' + suffix + '.png',
    });
  }
  return labels;
}
