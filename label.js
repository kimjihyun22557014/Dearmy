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
