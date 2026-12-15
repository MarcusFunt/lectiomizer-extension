// Lectiomizer website: theme, top navigation, browser-aware download, install count,
// screenshot tabs and the teachers' opt-out mail. Shared by every page; each part
// only runs when its elements are on the page.
(() => {
  const REPO = 'Turtlezztz/lectiomizer-extension';
  const RELEASES = `https://github.com/${REPO}/releases/latest`;
  const CHROME_STORE = 'https://chromewebstore.google.com/detail/lectiomizer/bcjodfpidkofibnfmdobgdmgdelekhdc';
  const STATS = 'https://lectiomizer.turtlezz.dk/v1/stats';
  const CONTACT = 'ov@turtlezz.dk';
  const $ = (id) => document.getElementById(id);
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  /* ---------- Theme: System → Lyst → Mørkt, like the app ---------- */
  const root = document.documentElement;
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => root.dataset.theme === 'dark' || (!root.dataset.theme && mq.matches);
  const DARK_SHOTS = new Set(['overview', 'schedule']);
  const shotSrc = (name) => `/assets/${name}${isDark() && DARK_SHOTS.has(name) ? '-dark' : ''}.png`;
  const nameOf = (src) => /\/assets\/([a-z]+)(?:-dark)?\.png/.exec(src)?.[1];
  const refreshShots = () => document.querySelectorAll('img[data-shot-src]').forEach((img) => {
    const name = nameOf(img.getAttribute('src'));
    if (name) img.src = shotSrc(name);
  });

  const themeBtn = $('theme');
  let theme = store.get('theme') || 'system';
  function applyTheme() {
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    const label = { system: 'System', light: 'Lyst', dark: 'Mørkt' }[theme];
    const icon = { system: 'i-sunmoon', light: 'i-sun', dark: 'i-moon' }[theme];
    if (themeBtn) {
      themeBtn.title = `Tema: ${label}`;
      themeBtn.setAttribute('aria-label', `Tema: ${label}`);
      themeBtn.querySelector('use').setAttribute('href', `/assets/icons.svg#${icon}`);
    }
    refreshShots();
  }
  applyTheme();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  themeBtn?.addEventListener('click', () => {
    theme = { system: 'light', light: 'dark', dark: 'system' }[theme];
    store.set('theme', theme);
    // Cross-fade the whole page where View Transitions exist.
    if (document.startViewTransition && !reduceMotion.matches) document.startViewTransition(applyTheme);
    else applyTheme();
  });
  mq.addEventListener?.('change', () => theme === 'system' && applyTheme());

  /* ---------- Top navigation ---------- */
  const topnav = $('topnav');
  const onScroll = () => topnav?.classList.toggle('scrolled', window.scrollY > 4);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const menuBtn = $('menu-btn'), menu = $('mobile-menu');
  const setMenu = (open) => {
    if (!menu) return;
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.querySelector('use').setAttribute('href', `/assets/icons.svg#${open ? 'i-x' : 'i-menu'}`);
  };
  menuBtn?.addEventListener('click', () => setMenu(menu.hidden));
  menu?.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false));
  matchMedia('(min-width: 721px)').addEventListener?.('change', (e) => e.matches && setMenu(false));

  /* ---------- The week: this week's dates, today highlighted ---------- */
  const days = [...document.querySelectorAll('.week .day')];
  if (days.length) {
    const now = new Date();
    const dow = (now.getDay() + 6) % 7; // 0 = Monday
    const monday = new Date(now);
    // On weekends, show the coming week.
    monday.setDate(now.getDate() - dow + (dow > 4 ? 7 : 0));
    days.forEach((el, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      el.querySelector('b').textContent = d.getDate();
      el.classList.toggle('today', dow <= 4 && i === dow);
    });
    // ISO week number
    const t = new Date(Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate() + 3));
    const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
    const week = 1 + Math.round(((t - firstThu) / 864e5 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
    const weekNo = $('week-no');
    if (weekNo) weekNo.textContent = `Uge ${week}`;
  }

  /* ---------- The now-line: the clock follows your scroll through the school day ----------
     The clock follows the line under the sticky week header. "Nu" follows the reading
     position farther down the screen, while the lesson title is still in view. */
  const nowline = $('nowline');
  const nowTime = $('now-time');
  const slots = [...document.querySelectorAll('.slot[data-start]')];
  if (nowline && nowTime && slots.length) {
    const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
    const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
    const lessons = [...document.querySelectorAll('.slot .lesson')];
    let marks = [];
    let lessonBounds = [];
    let lineY = 0;
    const measure = () => {
      lineY = nowline.getBoundingClientRect().top;
      marks = slots.map((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top + scrollY, bottom: r.bottom + scrollY, start: toMin(el.dataset.start), end: toMin(el.dataset.end) };
      });
      lessonBounds = lessons.map((el) => {
        const r = el.getBoundingClientRect();
        return { el, top: r.top + scrollY, bottom: r.bottom + scrollY };
      });
    };
    // Minutes at document position y: inside a slot, interpolate start → end; between slots,
    // interpolate the gap; above the first slot, count down from 07:45.
    const timeAt = (y) => {
      const first = marks[0];
      if (y <= first.top) return Math.max(first.start - 15, first.start - 15 * (first.top - y) / Math.max(first.top, 1));
      for (let i = 0; i < marks.length; i++) {
        const m = marks[i];
        if (y <= m.bottom) {
          if (y >= m.top) return m.start + (m.end - m.start) * (y - m.top) / Math.max(m.bottom - m.top, 1);
          const p = marks[i - 1];
          return p.end + (m.start - p.end) * (y - p.bottom) / Math.max(m.top - p.bottom, 1);
        }
      }
      return marks[marks.length - 1].end;
    };
    let shown = -1;
    let current = null;
    let override = null; // the intro count-up drives the clock for its first second
    const render = () => {
      const y = scrollY + lineY;
      const minutes = override ?? timeAt(y);
      const whole = Math.floor(minutes);
      if (whole !== shown) { shown = whole; nowTime.textContent = fmt(whole); }
      // Prefer the newest row to reach the middle, even beside a taller lesson.
      // Keep the hero selected at the top on tall screens.
      const middle = y + (innerHeight - lineY) / 2;
      let hit = null;
      for (const lesson of lessonBounds) {
        if (lesson.top <= middle && lesson.bottom > y && (!hit || lesson.top > hit.top)) hit = lesson;
      }
      const next = scrollY <= 0 ? lessons[0] : hit?.el;
      if (next !== current) {
        current?.classList.remove('is-now');
        next?.classList.add('is-now');
        current = next;
      }
    };
    let ticking = false;
    const onScrollLine = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { ticking = false; render(); });
    };
    measure();
    render();
    addEventListener('scroll', onScrollLine, { passive: true });
    addEventListener('resize', () => { measure(); render(); });
    document.fonts?.ready.then(() => { measure(); render(); });
    addEventListener('load', () => { measure(); render(); });
    // Images without dimensions can shift the layout: re-measure when they settle.
    if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); render(); }).observe(document.body);

    // Intro: the line draws in while the clock counts up from 07:30 to where it should be.
    if (!reduceMotion.matches) {
      nowline.classList.add('intro');
      const target = timeAt(scrollY + lineY);
      const from = target - 30;
      const t0 = performance.now();
      const dur = 1300;
      const step = (t) => {
        const p = Math.min(1, (t - t0) / dur);
        const e = 1 - Math.pow(2, -10 * p); // exponential ease-out
        override = p < 1 ? from + (target - from) * e : null;
        render();
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }

  /* ---------- Screenshot tabs (Features) ---------- */
  const tabs = [...document.querySelectorAll('.tab')];
  const shotImg = $('shot-img');
  const altText = { schedule: 'Skemaet', assignments: 'Opgaverne', homework: 'Lektierne', messages: 'Beskederne', grades: 'Karaktererne' };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      tabs.forEach((t) => {
        t.setAttribute('aria-selected', String(t === tab));
        t.tabIndex = t === tab ? 0 : -1;
      });
      const next = shotSrc(tab.dataset.shot);
      const swap = () => {
        shotImg.src = next;
        shotImg.alt = `${altText[tab.dataset.shot]} i Lectiomizer`;
      };
      if (reduceMotion.matches) { swap(); return; }
      // Fade out, swap once the new image is decoded, fade back in.
      shotImg.classList.add('swapping');
      const pre = new Image();
      pre.src = next;
      const done = () => { swap(); requestAnimationFrame(() => shotImg.classList.remove('swapping')); };
      (pre.decode ? pre.decode() : Promise.resolve()).then(done, done);
    });
    tab.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const next = tabs[(i + d + tabs.length) % tabs.length];
      next.focus();
      next.click();
    });
  });

  /* ---------- Which browser is this? ---------- */
  function detectBrowser() {
    const ua = navigator.userAgent;
    const brands = (navigator.userAgentData?.brands || []).map((b) => b.brand);
    const iPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
    const mobile = navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile/.test(ua) || iPadOS;
    let name;
    if (/Firefox|FxiOS/.test(ua)) name = 'firefox';
    else if (/Edg(A|iOS)?\//.test(ua) || brands.includes('Microsoft Edge')) name = 'edge';
    else if (/OPR\/|Opera/.test(ua) || brands.includes('Opera')) name = 'opera';
    else if (navigator.brave || brands.includes('Brave')) name = 'brave';
    else if (/SamsungBrowser/.test(ua)) name = 'samsung';
    else if (/Chrome|Chromium|CriOS/.test(ua)) name = 'chrome';
    else if (/Safari/.test(ua)) name = 'safari';
    else name = 'other';
    return { name, mobile };
  }

  const LABEL = { chrome: 'Chrome', edge: 'Edge', opera: 'Opera', brave: 'Brave', firefox: 'Firefox', safari: 'Safari', samsung: 'Samsung Internet', other: 'din browser' };
  const { name, mobile } = detectBrowser();
  const chromium = ['chrome', 'edge', 'opera', 'brave'].includes(name);
  const firefox = name === 'firefox' && !mobile;

  // Where "Download" goes. Firefox gets the signed XPI once the release is known.
  let target = { href: '/#alle-browsere', external: false };
  if (!mobile && chromium) target = { href: CHROME_STORE, external: true };
  else if (firefox) target = { href: RELEASES, external: false };
  const pointAt = (a) => {
    a.href = target.href;
    if (target.external) { a.target = '_blank'; a.rel = 'noreferrer'; } else { a.removeAttribute('target'); }
  };
  const downloadLinks = () => [...document.querySelectorAll('[data-download]'), $('dl-primary')].filter(Boolean);
  downloadLinks().forEach(pointAt);

  const primaryLabel = $('dl-primary-label'), note = $('dl-note');
  if (primaryLabel) {
    if (mobile) {
      primaryLabel.textContent = 'Se browsere til computer';
      note.textContent = 'Lectiomizer er en udvidelse til browseren på din computer. Åbn siden der for at hente den.';
    } else if (chromium) {
      primaryLabel.textContent = `Tilføj til ${LABEL[name]}`;
      note.textContent = {
        chrome: 'Gratis fra Chrome Web Store. Den opdaterer sig selv.',
        brave: 'Gratis fra Chrome Web Store. Den opdaterer sig selv.',
        edge: 'Fra Chrome Web Store. Edge spørger, om du vil tillade udvidelser fra andre butikker. Tryk Tillad og derefter Tilføj til Chrome.',
        opera: 'Fra Chrome Web Store. Installer først "Install Chrome Extensions" fra Operas egen butik.',
      }[name];
    } else if (firefox) {
      primaryLabel.textContent = 'Tilføj til Firefox';
      const v = /Firefox\/(\d+)/.exec(navigator.userAgent);
      note.textContent = v && Number(v[1]) < 142
        ? `Du har Firefox ${v[1]}. Opdater til version 142 eller nyere først (Hjælp → Om Firefox).`
        : 'Signeret af Mozilla og opdaterer sig selv. Firefox spørger, om github.com må installere tilføjelser: tryk Fortsæt til installation og derefter Tilføj.';
    } else if (name === 'safari') {
      primaryLabel.textContent = 'Se understøttede browsere';
      note.textContent = 'Safari er ikke understøttet endnu. Brug Chrome, Edge, Brave eller Firefox.';
    } else {
      primaryLabel.textContent = 'Vælg din browser';
    }
  }
  if (!mobile) document.querySelector(`.browser[data-browser="${firefox ? 'firefox' : name === 'chrome' ? 'chrome' : chromium ? 'edge' : ''}"]`)?.classList.add('current');

  /* ---------- Latest release: version and the signed Firefox file ---------- */
  fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((rel) => {
      const version = rel.tag_name?.replace(/^v/, '');
      if (version && $('version-badge')) $('version-badge').textContent = `Version ${version} er ude`;
      const xpi = rel.assets?.find((a) => a.name.endsWith('-firefox.xpi'))?.browser_download_url;
      if (!xpi) return;
      if ($('firefox-card')) {
        $('firefox-card').href = xpi;
        $('firefox-card-sub').textContent = `Version ${version} · Firefox 142+`;
      }
      if (firefox) { target = { href: xpi, external: false }; downloadLinks().forEach(pointAt); }
    })
    .catch(() => { /* GitHub rate limit or offline: the links already go to the releases page */ });

  /* ---------- Install count (GET /v1/stats) ---------- */
  const installsPill = $('installs-pill');
  if (installsPill) {
    fetch(STATS)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(({ installs }) => {
        if (!Number.isInteger(installs) || installs < 1) return;
        installsPill.innerHTML = `<strong>${installs.toLocaleString('da-DK')}+</strong> installationer`;
        installsPill.hidden = false;
      })
      .catch(() => { /* the pill stays hidden */ });
  }

  /* ---------- Teachers: prefilled opt-out mail ---------- */
  const optout = $('optout-mail');
  if (optout) {
    const subject = 'Fravalg af lærerbedømmelser i Lectiomizer';
    const body = ['Hej,', '', 'Jeg vil gerne fravælge lærerbedømmelser i Lectiomizer.', '', 'Navn: ', 'Skole: ', 'Link til mit skema i Lectio (valgfrit): ', '', 'Venlig hilsen'].join('\n');
    optout.href = `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  const toast = $('toast');
  let toastTimer;
  const showToast = (text) => {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  };
  $('copy-mail')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(CONTACT); showToast(`${CONTACT} er kopieret`); } catch { showToast(CONTACT); }
  });
})();
