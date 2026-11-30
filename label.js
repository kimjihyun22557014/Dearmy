export async function makeLabel(entry) {
  const image = new Image();
  image.src = entry.image;
  const font = '600 34px Pretendard, sans-serif';
  await Promise.all([image.decode(), document.fonts.load(font, entry.name).catch(() => [])]);
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 360;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, 600, 360);
  const scale = Math.min(520 / image.naturalWidth, 232 / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  context.filter = 'grayscale(1)';
  context.drawImage(image, (600 - width) / 2, 20 + (232 - height) / 2, width, height);
  context.filter = 'none';
  context.fillStyle = '#111';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = font;
  if (context.measureText(entry.name).width <= 536) {
    context.fillText(entry.name, 300, 300);
  } else {
    context.font = '600 27px Pretendard, sans-serif';
    const letters = Array.from(entry.name);
    const middle = Math.ceil(letters.length / 2);
    const nearbySpace = letters.lastIndexOf(' ', middle);
    const split = nearbySpace >= middle - 5 && nearbySpace > 0 ? nearbySpace : middle;
    context.fillText(letters.slice(0, split).join('').trim(), 300, 282, 536);
    context.fillText(letters.slice(split).join('').trim(), 300, 319, 536);
  }
  return canvas.toDataURL('image/png');
}

export function downloadLabel(entry, dataUrl) {
  const link = document.createElement('a');
  const name = entry.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim();
  link.href = dataUrl;
  link.download = (name || 'Dear My') + '-라벨.png';
  document.body.append(link);
  link.click();
  link.remove();
}

export async function printLabel(article) {
  const sheet = document.getElementById('print-label');
  const heading = article.querySelector('h3').cloneNode(true);
  const story = article.querySelector('p').cloneNode(true);
  for (const object of story.querySelectorAll('.inline-object')) {
    const photo = object.querySelector('img');
    photo.alt = '';
    photo.loading = 'eager';
    object.replaceWith(photo);
  }

  // Apply page margins only when printing an individual sticker.
  const pageRules = document.createElement('style');
  pageRules.media = 'print';
  pageRules.textContent = '@page { size: auto; margin: 0; }';
  const cleanup = () => {
    pageRules.remove();
    document.body.classList.remove('printing-label');
    sheet.replaceChildren();
  };
  sheet.replaceChildren(heading, story);
  try {
    await Promise.all([
      ...Array.from(story.querySelectorAll('img'), photo => photo.decode()),
      document.fonts.load('700 9px Pretendard', heading.textContent + story.textContent),
    ]);
    window.addEventListener('afterprint', cleanup, { once: true });
    document.head.append(pageRules);
    document.body.classList.add('printing-label');
    window.print();
  } catch (error) {
    window.removeEventListener('afterprint', cleanup);
    cleanup();
    throw error;
  }
}
