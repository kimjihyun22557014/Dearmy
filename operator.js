import { readOperatorToken, registerOperatorBrowser, verifyOperatorBrowser } from './store.js?v=operator-browser';

const status = document.getElementById('operator-status');
const generate = document.getElementById('operator-generate');
const setup = document.getElementById('operator-setup');
const sql = document.getElementById('operator-sql');
const verify = document.getElementById('operator-verify');

async function showSetup(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  sql.value = "insert into dear_my_private.operator_browser (singleton, token_hash)\n"
    + "values (true, decode('" + hash + "', 'hex'))\n"
    + "on conflict (singleton) do update set token_hash = excluded.token_hash;";
  setup.hidden = false;
  generate.hidden = true;
}

async function checkRegistration() {
  verify.disabled = true;
  try {
    if (await verifyOperatorBrowser()) {
      status.textContent = '이 브라우저에서 모든 등록 글을 수정할 수 있어요.';
      setup.hidden = true;
      sql.value = '';
    } else {
      status.textContent = '이 브라우저는 아직 등록되지 않았어요.';
      const token = readOperatorToken();
      if (token) await showSetup(token);
      else generate.hidden = false;
    }
  } catch {
    status.textContent = '등록 상태를 확인하지 못했어요. 잠시 후 다시 시도해주세요.';
    setup.hidden = false;
  } finally {
    verify.disabled = false;
  }
}

generate.addEventListener('click', async () => {
  try {
    await showSetup(registerOperatorBrowser());
  } catch {
    status.textContent = '이 브라우저에 등록 정보를 저장하지 못했어요.';
  }
});
verify.addEventListener('click', checkRegistration);
checkRegistration();
