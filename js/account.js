/* Sign in, sign up, password reset and account deletion. */
import { $, esc, toast } from './util.js';
import { supa, state, flush } from './store.js';
import { openDialog, openMenu, confirmDialog, icon } from './ui.js';

const home = () => location.origin + location.pathname;
const emailField = `<div class="field"><label for="a-email">Email</label>
  <input class="input" id="a-email" name="email" type="email" autocomplete="email" required></div>`;
const passField = (label, auto, hint = '') => `<div class="field"><label for="a-pass">${label}</label>
  <div class="pass"><input class="input" id="a-pass" name="password" type="password" autocomplete="${auto}" required>
  <button type="button" class="btn btn-ghost icon-btn" data-show aria-label="Show password" aria-pressed="false" title="Show password">${icon('eye')}</button></div>${hint}</div>`;
/* The eye button switches the password between hidden and shown. */
function wirePass(d) {
  const b = $('[data-show]', d), input = $('#a-pass', d);
  if (!b) return;
  b.onclick = () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(show));
    b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  };
}
const privacyNote = '<p class="hint">See the <a href="#/privacy" data-privacy>privacy page</a> for what is stored and how to delete it.</p>';
const MIN = 8;   // matches the minimum set in Supabase
const newPassHint = `<div class="hint">At least ${MIN} characters.</div>`;
const val = (form, n) => form.elements[n].value;

export function signIn(mode = 'in', { email: known = '', note = '' } = {}) {
  const up = mode === 'up';
  openDialog({
    title: up ? 'Create an account' : 'Sign in', size: 'roomy',
    html: `${note ? `<p role="status">${esc(note)}</p>` : ''}${up ? '<p>Your dictionaries stay private to you, and you can open them on any device.</p>' : ''}
      ${emailField}${up ? passField('Password', 'new-password', newPassHint) : passField('Password', 'current-password')}
      <div><button type="button" class="btn btn-ghost" data-swap>${up ? 'I already have an account' : 'Create an account instead'}</button>
      ${up ? '' : '<button type="button" class="btn btn-ghost" data-forgot>Forgot password</button>'}</div>
      ${up ? privacyNote : ''}`,
    submit: up ? 'Create account' : 'Sign in',
    onOpen(d, close) {
      wirePass(d);
      if (known) { $('#a-email', d).value = known; $('#a-pass', d).focus(); }
      const pv = $('[data-privacy]', d);
      if (pv) pv.onclick = () => close();
      $('[data-swap]', d).onclick = () => { const email = $('#a-email', d).value; close(); signIn(up ? 'in' : 'up', { email }); };
      const f = $('[data-forgot]', d);
      if (f) f.onclick = () => { const email = $('#a-email', d).value; close(); forgot(email); };
    },
    async onSubmit(form) {
      const email = val(form, 'email').trim(), password = val(form, 'password');
      if (!/^\S+@\S+$/.test(email)) return 'Enter your email address.';
      if (!password) return 'Enter your password.';
      if (!up) {
        const { error } = await supa.auth.signInWithPassword({ email, password });
        return error ? (error.code === 'invalid_credentials' ? 'That email and password do not match.' : error.message) : '';
      }
      if (password.length < MIN) return `Use at least ${MIN} characters for the password.`;
      const { data, error } = await supa.auth.signUp({ email, password, options: { emailRedirectTo: home() } });
      // For an email that already has an account, Supabase sends no email and returns a user with no identities.
      if (['user_already_exists', 'email_exists'].includes(error?.code) || (!error && !data.session && data.user?.identities?.length === 0)) {
        signIn('in', { email, note: `${email} already has an account. Sign in below, or choose Forgot password if you need a new one.` });
        return;
      }
      if (error) return error.message;
      if (!data.session) openDialog({ title: 'Check your email', html: `<p>We sent a link to ${esc(email)}. Open it in this browser to finish creating your account.</p>` });
    },
  });
}

function forgot(email) {
  openDialog({
    title: 'Reset your password', html: '<p>We will email you a link. Open it in this browser.</p>' + emailField, submit: 'Send link',
    onOpen: d => { $('#a-email', d).value = email; },
    async onSubmit(form) {
      const { error } = await supa.auth.resetPasswordForEmail(val(form, 'email').trim(), { redirectTo: home() });
      if (error) return error.message;
      toast('If that address has an account, a link is on its way');
    },
  });
}

/* A reset link announces itself twice, and in every open tab, so there is only ever one of these boxes,
   and saving in one tab closes it in the others. */
let passDialog = null;
supa?.auth.onAuthStateChange(event => { if (event === 'USER_UPDATED') passDialog?.close(); });
export function newPassword() {
  if (passDialog?.open) return;
  passDialog = openDialog({
    title: 'Choose a new password', html: passField('New password', 'new-password', newPassHint), submit: 'Save password',
    onOpen: wirePass,
    async onSubmit(form) {
      const password = val(form, 'password');
      if (password.length < MIN) return `Use at least ${MIN} characters for the password.`;
      const { error } = await supa.auth.updateUser({ password });
      if (error) return error.message;
      toast('Password changed');
    },
  });
}

export function accountMenu(anchor) {
  openMenu(anchor, [
    ['Change password', newPassword],
    ['Sign out', signOut],
    ['Delete account', deleteAccount, true],
  ]);
}
async function signOut() {
  const leave = async () => { const { error } = await supa.auth.signOut({ scope: 'local' }); return error?.message; };
  if (await flush()) { const msg = await leave(); if (msg) toast(msg); return; }
  confirmDialog('Some changes are not saved', 'The server could not be reached. Signing out now loses your latest edits.', 'Sign out anyway', leave);
}
function deleteAccount() {
  openDialog({
    title: 'Delete your account', submit: 'Delete everything', danger: true,
    html: `<p>This permanently deletes your account, all ${state.dicts.length} of your dictionaries and every entry in them. It cannot be undone. Export anything you want to keep first.</p>
      <div class="field"><label for="a-sure">Type DELETE to confirm</label><input class="input" id="a-sure" name="sure" autocomplete="off"></div>`,
    async onSubmit(form) {
      if (val(form, 'sure').trim() !== 'DELETE') return 'Type DELETE to confirm.';
      const { error } = await supa.rpc('delete_my_account');
      if (error) return error.message;
      await supa.auth.signOut({ scope: 'local' });
      toast('Your account has been deleted');
    },
  });
}
