const byId = id => document.getElementById(id);
const form = document.querySelector('#welcome form');
const input = byId('passcode');
const welcome = byId('welcome');
const reader = byId('reader');
const letter = byId('letter');
const stage = reader.querySelector('.gallery-stage');
const message = byId('message');
const digitGuides = document.querySelectorAll('.digit-guides i');
const reducedMotion = matchMedia('(prefers-reduced-motion:reduce)');
const giftDialog = byId('letter-gift');
const replyNote = byId('reply-note');
const replyForm = byId('reply-form');
const replyMessage = byId('reply-message');
const replyCopy = byId('reply-copy');
const replySend = byId('reply-send');
const replyStatus = byId('reply-status');
let revision = 0;
let checking = false;
let sendingReply = false;
let replyEndpoint = '';
let stopGallery = () => {};
const decode = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
function report(text) {
  message.textContent = text;
  message.hidden = !text;
}
function syncDigits() {
  digitGuides.forEach((guide, index) => {
    guide.classList.toggle('filled', index < input.value.length);
    guide.classList.toggle('current', index === input.value.length);
  });
}
syncDigits();
input.addEventListener('input', () => {
  input.value = input.value.replace(/[^0-9]/g, '');
  syncDigits();
  input.removeAttribute('aria-invalid');
  report('');
  revision++;
  checking = false;
  if (input.value.length === 8) checkPassword();
});
async function unlock(password) {
  const response = await fetch('letter.dat', {cache: 'no-store'});
  if (!response.ok) throw Error('load');
  const data = await response.json();
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({name:'PBKDF2',salt:decode(data.salt),iterations:180000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt']);
  const decrypted = await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(data.iv)},key,decode(data.data));
  return JSON.parse(new TextDecoder().decode(decrypted));
}
form.addEventListener('submit', event => {
  event.preventDefault();
  if (input.value.length === 8) checkPassword();
});
async function checkPassword() {
  if (checking || welcome.hidden) return;
  checking = true;
  const request = revision;
  try {
    const sections = await unlock(input.value);
    if (request !== revision) return;
    input.readOnly = true;
    input.blur();
    report('');
    renderLetter(sections);
    replyEndpoint = sections[0].replyEndpoint ?? '';
    const firstScene = stage.querySelector('[data-poster="window"]');
    firstScene.src = matchMedia('(max-aspect-ratio: 4/5)').matches ? firstScene.dataset.mobile : firstScene.dataset.src;
    const showLetter = () => {
      welcome.hidden = true;
      reader.hidden = false;
      document.body.classList.add('reading');
      letter.focus({preventScroll: true});
      window.scrollTo(0, 0);
      import('./gallery.js?v=watercolor-breeze').then(({startGallery}) => {
        if (request === revision && !reader.hidden) stopGallery = startGallery(stage, letter);
      }).catch(() => {});
    };
    if (document.startViewTransition && !reducedMotion.matches) {
      await document.startViewTransition(showLetter).finished;
    } else {
      showLetter();
    }
  } catch (error) {
    if (request !== revision) return;
    if (error.name === 'OperationError') {
      report('再猜一次？');
      input.setAttribute('aria-invalid','true');
      input.value = '';
      syncDigits();
      input.focus();
    } else {
      report('信纸未能载入，请刷新后再试。');
    }
  } finally {
    if (request === revision) {
      checking = false;
      input.readOnly = false;
    }
  }
}

function addGiftTrigger(paragraph, gift) {
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'gift-trigger';
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.append(...paragraph.childNodes);
  trigger.addEventListener('click', () => {
    byId('gift-amount').textContent = gift.amount;
    giftDialog.showModal();
  });
  paragraph.append(trigger);
}

function renderLetter(sections) {
  const content = document.createDocumentFragment();
  const opening = document.createElement('header');
  opening.className = 'frontispiece';
  opening.dataset.scene = 'window';
  const title = document.createElement('h2');
  title.id = 'letter-title';
  title.textContent = sections[0].title;
  opening.append(title);
  content.append(opening);

  for (const [index, section] of sections.entries()) {
    const sheet = document.createElement('div');
    sheet.className = 'letter-sheet';
    if (index === 0) sheet.classList.add('opening-sheet');
    if (section.scene) sheet.dataset.scene = section.scene;
    if (section.closing) sheet.classList.add('farewell');
    const passage = document.createElement('div');
    passage.className = 'passage';
    for (const [lineIndex, line] of section.text.entries()) {
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      if (line.startsWith('“长安')) paragraph.className = 'quotation';
      const formatting = section.format?.[lineIndex];
      if (formatting?.style) paragraph.classList.add(formatting.style);
      if (formatting?.emphasis) {
        paragraph.replaceChildren();
        let offset = 0;
        for (const [start, end] of formatting.emphasis) {
          const emphasis = document.createElement('strong');
          emphasis.textContent = line.slice(start, end);
          paragraph.append(line.slice(offset, start), emphasis);
          offset = end;
        }
        paragraph.append(line.slice(offset));
      }
      const finalWords = '静静地望着你。';
      if (index === sections.length - 1 && line.endsWith(finalWords)) {
        const signoff = document.createElement('span');
        signoff.className = 'letter-signoff';
        signoff.textContent = finalWords;
        paragraph.replaceChildren(line.slice(0, -finalWords.length), signoff);
      }
      if (formatting?.gift) addGiftTrigger(paragraph, formatting.gift);
      passage.append(paragraph);
    }
    sheet.append(passage);
    content.append(sheet);
  }

  letter.replaceChildren(content);
}

replyNote.addEventListener('toggle', () => {
  if (replyNote.open) replyNote.scrollIntoView({block: 'nearest'});
});
replyMessage.addEventListener('input', () => {
  replyStatus.textContent = '';
  if (!replyMessage.value.trim()) replyCopy.hidden = true;
});
replyCopy.addEventListener('click', async () => {
  const reading = revision;
  try {
    await navigator.clipboard.writeText(replyMessage.value);
    if (reading === revision) replyStatus.textContent = '纸条已复制，发我微信就好。';
  } catch {
    if (reading !== revision) return;
    replyMessage.focus();
    replyMessage.select();
    replyStatus.textContent = '请复制选中的文字，再发我微信。';
  }
});
replyForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (sendingReply) return;

  const message = replyMessage.value.trim();
  if (!message) {
    replyStatus.textContent = '先写一句话，再寄出吧。';
    return;
  }
  if (!replyEndpoint) {
    replyStatus.textContent = '暂时寄不出去。可以复制纸条发我微信。';
    replyCopy.hidden = false;
    return;
  }

  sendingReply = true;
  replyMessage.readOnly = true;
  replyCopy.hidden = true;
  replySend.disabled = true;
  replyStatus.textContent = '正在寄出…';
  const reading = revision;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(replyEndpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {Accept: 'application/json', 'Content-Type': 'application/json'},
      body: JSON.stringify({message, _subject: '遇见你，真好 · 一张回信'})
    });
    const {success} = await response.json();
    if (!response.ok || (success !== true && success !== 'true')) throw Error('reply submission');
    if (reading === revision) {
      replyForm.reset();
      replyStatus.textContent = '纸条寄出啦。';
    }
  } catch {
    if (reading === revision) {
      replyStatus.textContent = '暂时没收到寄出确认。可以复制纸条发我微信。';
      replyCopy.hidden = false;
    }
  } finally {
    clearTimeout(timeout);
    sendingReply = false;
    replyMessage.readOnly = false;
    replySend.disabled = false;
  }
});

function closeBook() {
  stopGallery();
  stopGallery = () => {};
  revision++;
  checking = false;
  input.readOnly = false;
  if (giftDialog.open) giftDialog.close();
  replyNote.open = false;
  replyEndpoint = '';
  replyForm.reset();
  replyCopy.hidden = true;
  replyStatus.textContent = '';
  reader.hidden = true;
  document.body.classList.remove('reading');
  letter.replaceChildren();
  form.reset();
  syncDigits();
  input.removeAttribute('aria-invalid');
  welcome.hidden = false;
  welcome.tabIndex = -1;
  welcome.focus({preventScroll:true});
  window.scrollTo(0,0);
}
byId('close').onclick = closeBook;
document.addEventListener('keydown', event => {
  if (!reader.hidden && !giftDialog.open && event.key === 'Escape') closeBook();
});
