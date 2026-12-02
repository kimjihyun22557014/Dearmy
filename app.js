import { config } from './config.js';
import { makeTapeLabels } from './label.js?v=tape-rows';
import { makeCutout, prepareImageFile, toDataUrl } from './photo.js?v=heic-upload';
import { loadEntries, saveEntry, canManageEntry, canEditEntry, verifyOperatorBrowser, manageEntry, shared, invalidConfig } from './store.js?v=operator-browser';
import { element, floatHeart, wordsScene } from './scenes.js?v=article-labels';

const examples = [
  ['camera', '필름 카메라', '3년', '주말에 집을 나설 때 필름 카메라를 챙겨요. 같은 길도 한 장 남길 만한 장면이 있는지 천천히 보게 됐어요.'],
  ['bear', '곰 인형', '12년', '잠들기 전에 곰 인형을 꼭 옆에 둬요. 오래 안고 다녀서 한쪽 귀가 접혀 있는데 그 모양이 제일 익숙해요.'],
  ['headphones', '빨간 헤드폰', '2년', '등굣길에 지하철을 타면 빨간 헤드폰을 꺼내요. 예전에는 도착 시간만 봤는데 요즘은 팟캐스트 한 편을 다 듣고 내려요.'],
  ['notebook', '파란 수첩', '8개월', '작업하다 떠오른 말이나 그림을 파란 수첩에 적어요. 책상을 비우고 나서도 뭘 생각하고 있었는지 다시 찾을 수 있어 좋아요.'],
  ['keys', '열쇠고리', '4년', '집을 나서면서 주머니 속 열쇠고리를 한 번 만져봐요. 보라색 장식이 손끝에 닿으면 열쇠를 챙겼다는 걸 바로 알아요.'],
  ['mug', '노란 머그컵', '5년', '아침에 노란 머그컵에 따뜻한 물을 따라요. 손잡이에 손가락 두 개가 꼭 맞아서 다른 컵이 있어도 이걸 먼저 집게 돼요.'],
].map(([id, name, duration, story]) => ({ id: 'example-' + id, image: './assets/' + id + '.png', name, duration, story, example: true }));

const ENTRIES_PER_PAGE = 10;

const get = id => document.getElementById(id);
const scene = get('scene');
const pagination = get('pagination');
const previousPage = get('previous-page');
const nextPage = get('next-page');
const pageNumber = get('page-number');
const storyDialog = get('story');
const storyActions = get('story-actions');
const storyBody = get('story-body');
const storyEdit = get('story-edit');
const storyDelete = get('story-delete');
const storyStatus = get('story-status');
const editStoryButton = get('edit-story');
const deleteStoryButton = get('delete-story');
let activeStory;
let managingStory = false;
const uploadDialog = get('upload');
const form = get('upload-form');
const photo = get('photo');
const retryPhoto = get('retry-photo');
const publish = get('publish');
const processing = get('processing');
const original = get('original');
const cutout = get('cutout');
const formError = get('form-error');
const notice = get('notice');

let records = [];
let page = 1;
let selectedImage, preparedPhoto, originalUrl, cutoutUrl, requestVersion = 0, entryId;
let saving = false, preparingPhoto = false;

function showStoryView() {
  storyEdit.hidden = true;
  storyDelete.hidden = true;
  storyBody.hidden = false;
  updateStoryActions();
  storyStatus.textContent = '';
}

function updateStoryActions() {
  editStoryButton.hidden = !canEditEntry(activeStory);
  deleteStoryButton.hidden = !canManageEntry(activeStory);
  storyActions.hidden = editStoryButton.hidden && deleteStoryButton.hidden;
}

verifyOperatorBrowser().then(() => {
  if (storyDialog.open && storyEdit.hidden && storyDelete.hidden) updateStoryActions();
}).catch(() => {
  // Participants can still use their existing ownership tokens.
});

function openStory(entry) {
  activeStory = entry;
  get('story-image').src = entry.image;
  get('story-image').alt = entry.name;
  get('story-title').textContent = entry.name;
  get('story-meta').textContent = entry.duration + ' 함께한 물건' + (entry.example ? ' · 예시 기록' : '');
  get('story-text').textContent = entry.story;
  showStoryView();
  if (!storyDialog.open) storyDialog.showModal();
}

editStoryButton.addEventListener('click', () => {
  const fields = storyEdit.elements;
  fields.namedItem('name').value = activeStory.name;
  fields.namedItem('duration').value = activeStory.duration;
  fields.namedItem('story').value = activeStory.story;
  storyBody.hidden = storyActions.hidden = true;
  storyEdit.hidden = false;
  fields.namedItem('name').focus();
});
deleteStoryButton.addEventListener('click', () => {
  storyActions.hidden = true;
  storyDelete.hidden = false;
  get('cancel-delete').focus();
});
get('cancel-edit').addEventListener('click', () => {
  showStoryView();
  editStoryButton.focus();
});
get('cancel-delete').addEventListener('click', () => {
  showStoryView();
  deleteStoryButton.focus();
});
storyDialog.addEventListener('cancel', event => {
  if (managingStory) {
    event.preventDefault();
  } else if (!storyEdit.hidden || !storyDelete.hidden) {
    event.preventDefault();
    const button = storyEdit.hidden ? deleteStoryButton : editStoryButton;
    showStoryView();
    button.focus();
  }
});

async function submitStoryChange(event, removeEntry) {
  event.preventDefault();
  if (managingStory) return;
  const entry = { ...activeStory };
  const controls = event.currentTarget.querySelectorAll('input, textarea, button');
  if (!removeEntry) {
    const fields = new FormData(storyEdit);
    entry.name = fields.get('name').trim();
    entry.duration = fields.get('duration').trim();
    entry.story = fields.get('story').trim();
    if (!entry.name || !entry.duration || !entry.story) {
      storyStatus.textContent = '이름, 함께한 시간, 이야기를 모두 적어주세요.';
      return;
    }
  }
  managingStory = true;
  storyStatus.textContent = '';
  for (const control of controls) control.disabled = true;
  try {
    await manageEntry(entry, removeEntry);
    records = removeEntry
      ? records.filter(record => record.id !== entry.id)
      : records.map(record => record.id === entry.id ? entry : record);
    render();
    if (removeEntry) {
      storyDialog.close();
      notice.textContent = '기록을 삭제했어요.';
      scene.focus({ preventScroll: true });
    } else {
      openStory(entry);
      storyStatus.textContent = '수정했어요.';
      editStoryButton.focus();
    }
  } catch (error) {
    storyStatus.textContent = removeEntry
      ? '기록을 삭제하지 못했어요. 다시 시도해주세요.'
      : error.message === '운영자 브라우저 등록을 확인해주세요.'
        ? error.message
        : '기록을 수정하지 못했어요. 다시 시도해주세요.';
  } finally {
    managingStory = false;
    for (const control of controls) control.disabled = false;
  }
}
storyEdit.addEventListener('submit', event => submitStoryChange(event, false));
storyDelete.addEventListener('submit', event => submitStoryChange(event, true));

let preparingLabel = false;
function makeLabelActions(entry) {
  const actions = element('div', 'label-actions');
  actions.setAttribute('role', 'group');
  actions.setAttribute('aria-label', entry.name + ' 라벨');
  const status = element('span', 'label-status');
  status.setAttribute('role', 'status');
  const control = element('button', 'primary');
  control.type = 'button';
  control.title = '라벨 인쇄 형식 선택';
  control.setAttribute('aria-label', '라벨 인쇄 형식 선택');
  control.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M7 8V3h10v5M7 17H3V8h18v9h-4M7 14h10v7H7zM17 11h1"/></svg>';
  const choices = element('div', 'label-choices');
  choices.hidden = true;
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', '라벨 줄 수');
  control.setAttribute('aria-expanded', 'false');
  control.addEventListener('click', () => {
    if (preparingLabel) return;
    choices.hidden = !choices.hidden;
    control.setAttribute('aria-expanded', String(!choices.hidden));
    if (!choices.hidden) choices.firstElementChild.focus();
  });

  async function saveLabel(rows) {
    if (preparingLabel) return;
    choices.hidden = true;
    control.setAttribute('aria-expanded', 'false');
    preparingLabel = true;
    control.disabled = true;
    for (const link of status.querySelectorAll('[data-label-download]')) URL.revokeObjectURL(link.href);
    status.textContent = '라벨을 만드는 중이에요.';
    try {
      const labels = await makeTapeLabels(entry, actions.closest('.word-entry'), rows);
      if (!actions.isConnected) return;
      status.textContent = labels.length === 1 ? '라벨 파일을 준비했어요.' : '긴 글을 여러 장으로 나눴어요.';
      const links = labels.map(({ blob, name, widthMM }, index) => {
        const caption = labels.length === 1 ? '다시 저장' : `${index + 1}번 저장`;
        const link = element('a', '', `${caption} (${widthMM}mm)`);
        link.download = name;
        link.href = URL.createObjectURL(blob);
        link.dataset.labelDownload = '';
        status.append(' ', link);
        return link;
      });
      if (links.length === 1) links[0].click();
    } catch {
      status.textContent = '라벨을 만들지 못했어요. 다시 시도해주세요.';
    } finally {
      preparingLabel = false;
      control.disabled = false;
      if (actions.isConnected && document.activeElement === document.body) control.focus();
    }
  }

  for (const [rows, caption] of [[1, '한 줄 크게'], [2, '두 줄 짧게']]) {
    const choice = element('button', 'primary', caption);
    choice.type = 'button';
    choice.addEventListener('click', () => saveLabel(rows));
    choices.append(choice);
  }
  choices.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      choices.hidden = true;
      control.setAttribute('aria-expanded', 'false');
      control.focus();
    }
  });
  actions.append(status, choices, control);
  return actions;
}

function render() {
  const entries = config.showExamples ? [...records, ...examples] : records;
  const totalPages = Math.max(1, Math.ceil(entries.length / ENTRIES_PER_PAGE));
  page = Math.min(Math.max(page, 1), totalPages);
  const start = (page - 1) * ENTRIES_PER_PAGE;

  for (const link of scene.querySelectorAll('[data-label-download]')) URL.revokeObjectURL(link.href);
  scene.replaceChildren();
  if (entries.length) {
    wordsScene(scene, entries.slice(start, start + ENTRIES_PER_PAGE), openStory, makeLabelActions);
  } else {
    scene.append(element('p', 'empty', '아직 등록된 물건이 없어요. 첫 물건을 올려보세요.'));
  }
  pagination.hidden = totalPages === 1;
  previousPage.disabled = page === 1;
  nextPage.disabled = page === totalPages;
  pageNumber.textContent = page + ' / ' + totalPages;
}

function goToPage(number) {
  page = number;
  render();
  scene.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

previousPage.addEventListener('click', () => goToPage(page - 1));
nextPage.addEventListener('click', () => goToPage(page + 1));

function clearPhoto() {
  requestVersion++;
  selectedImage = preparedPhoto = undefined;
  preparingPhoto = false;
  if (originalUrl) URL.revokeObjectURL(originalUrl);
  if (cutoutUrl) URL.revokeObjectURL(cutoutUrl);
  originalUrl = cutoutUrl = undefined;
  original.removeAttribute('src');
  cutout.removeAttribute('src');
  original.closest('.previews').hidden = true;
  cutout.hidden = true;
  retryPhoto.hidden = true;
  processing.textContent = '';
  formError.textContent = '';
  publish.disabled = true;
}

let cutoutMethod;

async function preparePhoto({ retry = false } = {}) {
  if (retry && (preparingPhoto || saving)) return;
  if (!retry) {
    clearPhoto();
    cutoutMethod = undefined;
  }
  const file = photo.files[0];
  if (!file) return;
  const version = ++requestVersion;
  if (file.size > 15 * 1024 * 1024) {
    formError.textContent = '15MB 이하의 사진을 올려주세요.';
    return;
  }

  preparingPhoto = true;
  retryPhoto.hidden = true;
  publish.disabled = true;
  const showProgress = message => {
    if (requestVersion === version) processing.textContent = message;
  };
  showProgress('사진을 읽는 중이에요.');
  try {
    if (!preparedPhoto) {
      const decoded = await prepareImageFile(file, showProgress);
      if (requestVersion !== version) return;
      preparedPhoto = decoded;
      originalUrl = URL.createObjectURL(decoded);
      original.src = originalUrl;
      original.closest('.previews').hidden = false;
    }
    showProgress('사진에서 물건을 찾는 중이에요.');
    const { blob, method } = await makeCutout(preparedPhoto, showProgress, {
      forceModel: retry,
      detailed: retry && cutoutMethod === 'model',
    });
    if (requestVersion !== version) return;
    selectedImage = blob;
    cutoutMethod = method;
    if (cutoutUrl) URL.revokeObjectURL(cutoutUrl);
    cutoutUrl = URL.createObjectURL(blob);
    cutout.src = cutoutUrl;
    cutout.hidden = false;
    processing.textContent = '배경 제거가 끝났어요. 윤곽을 확인해보세요.';
    retryPhoto.textContent = '배경 제거 다시 하기';
    retryPhoto.hidden = method === 'transparent' || method === 'detailed';
  } catch (error) {
    if (requestVersion !== version) return;
    processing.textContent = error.message || '배경을 지우는 중에 문제가 생겼어요.';
    if (selectedImage) processing.textContent += ' 이전 미리보기는 그대로 사용할 수 있어요.';
    retryPhoto.textContent = preparedPhoto ? '배경 제거 다시 시도' : '사진 다시 불러오기';
    retryPhoto.hidden = false;
  } finally {
    if (requestVersion === version) {
      preparingPhoto = false;
      publish.disabled = !selectedImage || invalidConfig;
    }
  }
}

photo.addEventListener('change', () => preparePhoto());
retryPhoto.addEventListener('click', () => preparePhoto({ retry: true }));
get('storage-note').textContent = invalidConfig
  ? '공동 아카이브 설정을 확인해주세요.'
  : (shared ? '사진과 이야기가 공개 아카이브에 올라가요.' : '시연 모드에서는 이 브라우저에만 기록이 저장돼요.');
get('add').addEventListener('click', () => {
  entryId = crypto.randomUUID();
  uploadDialog.showModal();
});
for (const node of document.querySelectorAll('[data-close]')) {
  node.addEventListener('click', () => {
    const dialog = node.closest('dialog');
    if ((dialog === uploadDialog && saving) || (dialog === storyDialog && managingStory)) return;
    dialog.close();
  });
}
uploadDialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
uploadDialog.addEventListener('close', () => {
  form.reset();
  clearPhoto();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (saving || preparingPhoto || !selectedImage) return;
  const fields = new FormData(form);
  const name = fields.get('name').trim();
  const duration = fields.get('duration').trim();
  const story = fields.getAll('answer')
    .map(answer => answer.trim())
    .filter(Boolean)
    .join('\n\n');
  if (!name || !duration) {
    formError.textContent = '물건의 이름과 함께한 시간을 입력해주세요.';
    return;
  }
  if (!story) {
    formError.textContent = '질문에 하나 이상 답해주세요.';
    return;
  }

  saving = true;
  for (const control of form.querySelectorAll('input, textarea, button')) control.disabled = true;
  formError.textContent = '';
  try {
    const entry = { id: entryId, name, duration, story, image: await toDataUrl(selectedImage) };
    await saveEntry(entry);
    records = [entry, ...records.filter(record => record.id !== entry.id)];
    notice.textContent = shared ? '물건을 공동 아카이브에 올렸어요.' : '물건을 이 브라우저에 저장했어요.';
    uploadDialog.close();
    goToPage(1);
  } catch (error) {
    formError.textContent = error.name === 'QuotaExceededError'
      ? '브라우저 저장 공간이 가득 찼어요.'
      : '등록하지 못했어요. 연결 또는 저장 설정을 확인한 뒤 다시 시도해주세요.';
  } finally {
    saving = false;
    for (const control of form.querySelectorAll('input, textarea, button')) control.disabled = false;
    publish.disabled = !selectedImage || invalidConfig;
  }
});

render();

const scrollRefreshParam = 'scroll-refresh';
const currentUrl = new URL(window.location.href);
const fromScrollRefresh = currentUrl.searchParams.has(scrollRefreshParam);
if (fromScrollRefresh) {
  currentUrl.searchParams.delete(scrollRefreshParam);
  window.history.replaceState(window.history.state, '', currentUrl);
}

const refreshStatus = get('refresh-status');
const desk = scene.closest('.desk');
let refreshing = false;

function showPull(progress) {
  const offset = Math.min(progress, 1.2) * 52;
  desk.style.setProperty('--pull-offset', offset + 'px');
  const message = progress === 0 ? ''
    : refreshing ? '새로고침 중이에요'
    : progress >= 1 ? '놓으면 새로고침돼요'
    : '당겨서 새로고침';
  refreshStatus.classList.toggle('is-visible', progress >= .3);
  if (refreshStatus.textContent !== message) refreshStatus.textContent = message;
}

function refreshFromTop() {
  if (refreshing) return;
  refreshing = true;
  showPull(1);
  window.setTimeout(() => {
    const url = new URL(window.location.href);
    url.searchParams.set(scrollRefreshParam, '1');
    window.history.replaceState(window.history.state, '', url);
    window.location.reload();
  }, 480);
}

function resetPull() {
  if (!refreshing) showPull(0);
}

let touchStart;
let pullDistance = 0;
window.addEventListener('touchstart', event => {
  if (refreshing) return;
  pullDistance = 0;
  touchStart = window.scrollY <= 0 && event.touches.length === 1 && !event.target.closest?.('dialog')
    ? event.touches[0]
    : undefined;
}, { passive: true });
window.addEventListener('touchmove', event => {
  if (!touchStart || refreshing) return;
  if (event.touches.length !== 1 || window.scrollY > 0) {
    touchStart = undefined;
    resetPull();
    return;
  }
  const touch = event.touches[0];
  const distance = touch.clientY - touchStart.clientY;
  if (distance <= Math.abs(touch.clientX - touchStart.clientX)) {
    touchStart = undefined;
    resetPull();
    return;
  }
  pullDistance = distance;
  showPull(pullDistance / 85);
  if (event.cancelable) event.preventDefault();
}, { passive: false });
window.addEventListener('touchend', () => {
  if (touchStart && pullDistance >= 85) refreshFromTop();
  else if (touchStart) resetPull();
  touchStart = undefined;
}, { passive: true });
window.addEventListener('touchcancel', () => {
  if (touchStart) resetPull();
  touchStart = undefined;
}, { passive: true });

let lastWheel = -Infinity;
let wheelPull = 0;
let wheelStartedAtTop = false;
let wheelReset;
window.addEventListener('wheel', event => {
  if (refreshing || touchStart) return;
  if (event.timeStamp - lastWheel > 180) {
    wheelPull = 0;
    wheelStartedAtTop = window.scrollY <= 0;
  }
  lastWheel = event.timeStamp;
  if (window.scrollY > 0 || event.deltaY >= 0 || event.ctrlKey || event.target.closest?.('dialog')) {
    wheelStartedAtTop = false;
    resetPull();
    return;
  }
  if (!wheelStartedAtTop || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
  wheelPull += Math.min(-event.deltaY * unit, 70);
  window.clearTimeout(wheelReset);
  if (wheelPull >= 120) {
    refreshFromTop();
  } else {
    showPull(wheelPull / 120);
    wheelReset = window.setTimeout(resetPull, 180);
  }
}, { passive: true });

const welcome = get('welcome');
let closingWelcome = false;
welcome.addEventListener('submit', event => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  event.preventDefault();
  if (closingWelcome) return;
  closingWelcome = true;

  const closeButton = event.submitter || welcome.querySelector('.welcome-close');
  for (let index = 0; index < 7; index++) {
    const heart = floatHeart(closeButton, '#0b7232', { delay: index * 55, distance: 2.3, duration: 1150 });
    heart.classList.add('welcome-spark');
  }

  const animation = welcome.animate(
    [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.94)' }],
    { duration: 300, easing: 'ease-out', fill: 'forwards' },
  );
  const closeWelcome = () => {
    if (welcome.open) welcome.close();
    animation.cancel();
  };
  animation.finished.then(closeWelcome, closeWelcome);
});
welcome.addEventListener('close', () => {
  closingWelcome = false;
  scene.focus({ preventScroll: true });
});
welcome.addEventListener('keydown', event => {
  if (event.key === 'Escape') welcome.close();
});
if (!fromScrollRefresh) welcome.show();

try {
  records = await loadEntries();
  if (records.length) render();
  if (invalidConfig) notice.textContent = '공동 아카이브 설정을 확인해주세요.';
} catch {
  notice.textContent = '저장된 기록을 불러오지 못했어요. 페이지를 새로고침해주세요.';
}
