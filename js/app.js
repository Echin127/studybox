/* Startup and routing.
   #/                        Studybox hub
   #/guides                  Programming Guides grid
   #/d/<dictionary>/<entry>  one dictionary
   #/tutorial #/samples #/about */
import { $, toast } from './util.js';
import { state, start, subscribe, getDict, switchTo, acceptGuestOffer, declineGuestOffer } from './store.js';
import { renderHub, renderHome, renderTutorial, renderSamples, renderAbout, renderPrivacy } from './home.js';
import './settings.js';
import { renderDictionary, leaveDictionary, drawSave } from './dictionary.js';
import { newPassword } from './account.js';
import { setBanner } from './runtimes.js';
import { plural } from './util.js';

const view = $('#view');
const PAGES = { tutorial: ['Tutorial', renderTutorial], samples: ['Samples', renderSamples], about: ['About', renderAbout], privacy: ['Privacy', renderPrivacy] };
let page = '';

function route() {
  const [a = '', id, entry] = location.hash.replace(/^#\/?/, '').split('/');
  const name = Object.hasOwn(PAGES, a) ? a : a === 'd' || a === 'guides' ? a : 'home';
  const same = page === name;
  page = name;
  document.body.classList.toggle('in-dict', name === 'd');
  if (name !== 'd') leaveDictionary();
  if (PAGES[name]) {
    document.title = `${PAGES[name][0]} · Studybox`;
    if (!same) PAGES[name][1](view);       // static: no need to redraw on data changes
    return;
  }
  document.title = name === 'guides' ? 'Programming Guides · Studybox' : name === 'home' ? 'Studybox: free study tools for university students' : 'Studybox';
  if (name === 'home') { renderHub(view, !same); return; }
  if (state.loading) { view.innerHTML = '<div class="message">Loading your dictionaries…</div>'; leaveDictionary(); return; }
  if (state.loadError) {
    leaveDictionary();
    view.innerHTML = '<div class="message"><h2>Your guides did not load</h2><p></p><button class="btn btn-primary">Try again</button></div>';
    $('p', view).textContent = state.loadError;
    $('button', view).onclick = () => switchTo(state.user);
    return;
  }
  if (name === 'd') {
    const d = getDict(id);
    if (!d) { location.replace('#/guides'); return; }
    document.title = `${d.title} · Studybox`;
    renderDictionary(view, id, entry);
  } else renderHome(view);
}

/* One bar at the top, for a language starting up or an offer to keep guest work. */
let banner = '';
function drawNotice() {
  const n = $('#notice');
  n.hidden = !banner && !state.guestOffer;
  if (banner) { n.textContent = banner; return; }
  if (!state.guestOffer) return;
  n.innerHTML = '<span></span><button class="btn btn-primary">Add to my account</button><button class="btn btn-ghost">Not now</button>';
  $('span', n).textContent = `This browser has ${plural(state.guestOffer, 'dictionary', 'dictionaries')} from before you signed in.`;
  const [yes, no] = n.querySelectorAll('button');
  yes.onclick = async () => { yes.disabled = true; toast(await acceptGuestOffer() ? 'Added to your account' : 'Not saved yet. The site will keep trying.'); };
  no.onclick = declineGuestOffer;
}
setBanner(text => { banner = text; drawNotice(); });

subscribe(what => {
  if (what === 'save') { drawSave(); return; }
  drawNotice();
  route();
});
window.addEventListener('hashchange', route);
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || $('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  const s = $('.search');
  if (s) { e.preventDefault(); s.focus(); s.select(); }
});

route();
start(newPassword);
