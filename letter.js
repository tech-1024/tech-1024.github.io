const byId = id => document.getElementById(id);
const form = document.querySelector('form');
const input = byId('passcode');
const welcome = byId('welcome');
const reader = byId('reader');
const letter = byId('letter');
const stage = reader.querySelector('.gallery-stage');
const message = byId('message');
const digitGuides = document.querySelectorAll('.digit-guides i');
const reducedMotion = matchMedia('(prefers-reduced-motion:reduce)');
let revision = 0;
let checking = false;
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
function sceneBreak(name) {
  const element = document.createElement('div');
  element.className = 'scene-break';
  element.dataset.scene = name;
  element.setAttribute('aria-hidden', 'true');
  return element;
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

  let sheet;
  for (const [index, section] of sections.entries()) {
    if ([0, 4, 9, 13, 15, 18].includes(index)) {
      sheet = document.createElement('div');
      sheet.className = 'letter-sheet';
      if (index === 9) content.append(sceneBreak('forest'));
      if (index === 13) content.append(sceneBreak('garden'));
      if (index === 18) {
        const ending = sceneBreak('ending');
        ending.classList.add('return-window');
        content.append(ending);
        sheet.classList.add('farewell');
      }
      if (index === 0) sheet.classList.add('opening-sheet');
      content.append(sheet);
    }
    const passage = document.createElement('div');
    passage.className = 'passage';
    for (const line of section.text) {
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      if (line.startsWith('“长安')) paragraph.className = 'quotation';
      const finalWords = '静静地望着你。';
      if (index === sections.length - 1 && line.endsWith(finalWords)) {
        const signoff = document.createElement('span');
        signoff.className = 'letter-signoff';
        signoff.textContent = finalWords;
        paragraph.replaceChildren(line.slice(0, -finalWords.length), signoff);
      }
      passage.append(paragraph);
    }
    sheet.append(passage);
  }

  const close = document.createElement('button');
  close.className = 'close-end';
  close.type = 'button';
  close.textContent = '收起信件';
  close.addEventListener('click', closeBook);
  sheet.append(close);
  letter.replaceChildren(content);
}

function closeBook() {
  stopGallery();
  stopGallery = () => {};
  revision++;
  checking = false;
  input.readOnly = false;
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
  if (!reader.hidden && event.key === 'Escape') closeBook();
});
