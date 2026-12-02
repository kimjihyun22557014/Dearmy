const resolutionScale = 4;
const dotsPerMeter = Math.round(180 * resolutionScale / 0.0254);
const printHeight = 48; // Fit inside the 50 printable dots on 9 mm TZe tape.
const padding = 1;
const graphemes = new Intl.Segmenter('ko', { granularity: 'grapheme' });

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

function drawText(context, element, origin) {
  const style = getComputedStyle(element);
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
  context.fillStyle = style.color;
  context.textBaseline = 'alphabetic';
  const range = document.createRange();

  for (const node of element.childNodes) {
    if (node.nodeType !== Node.TEXT_NODE || !node.data) continue;
    range.setStart(node, 0);
    let run;
    const drawRun = () => {
      if (!run) return;
      const text = node.data.slice(run.start, run.end).replace(/[\t\n\r\f ]+/g, ' ');
      const { fontBoundingBoxAscent, fontBoundingBoxDescent } = context.measureText(text);
      const baseline = run.box.top + (run.box.height + fontBoundingBoxAscent - fontBoundingBoxDescent) / 2;
      context.fillText(text, run.box.left - origin.left, baseline - origin.top);
    };

    for (const { segment, index } of graphemes.segment(node.data)) {
      range.setStart(node, index);
      range.setEnd(node, index + segment.length);
      const box = range.getBoundingClientRect();
      if (!box.width) continue;
      if (run && Math.abs(run.box.top - box.top) > .5) {
        drawRun();
        run = undefined;
      }
      if (!run) run = { start: index, box };
      run.end = index + segment.length;
    }
    drawRun();
  }
}

export async function makeTapeLabel(entry, article) {
  const heading = article.querySelector('h3');
  const story = article.querySelector('p');
  const photo = story.querySelector('.inline-object img');
  photo.loading = 'eager';
  await Promise.all([photo.decode(), document.fonts.ready]);

  const origin = heading.getBoundingClientRect();
  const storyBox = story.getBoundingClientRect();
  const sourceHeight = storyBox.bottom - origin.top;
  const sourceWidth = Math.max(origin.right, storyBox.right) - origin.left;
  const scale = (printHeight - 2 * padding) * resolutionScale / sourceHeight;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(sourceWidth * scale + 2 * padding * resolutionScale);
  canvas.height = printHeight * resolutionScale;

  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.translate(padding * resolutionScale, padding * resolutionScale);
  context.scale(scale, scale);
  drawText(context, heading, origin);
  drawText(context, story, origin);

  const imageBox = photo.getBoundingClientRect();
  const imageScale = Math.min(imageBox.width / photo.naturalWidth, imageBox.height / photo.naturalHeight);
  const w = photo.naturalWidth * imageScale;
  const h = photo.naturalHeight * imageScale;
  context.drawImage(photo, imageBox.left - origin.left + (imageBox.width - w) / 2,
    imageBox.top - origin.top + (imageBox.height - h) / 2, w, h);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(result => result ? resolve(result) : reject(new Error('PNG export failed')), 'image/png');
  });
  const base = ('DearMy-' + entry.name).replace(/[\\/:*?"<>|\p{Cc}]/gu, '-').slice(0, 90);
  return { blob: await setPrintResolution(blob), name: base + '-9mm.png' };
}
