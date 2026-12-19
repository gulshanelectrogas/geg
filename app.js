(function () {
  'use strict';
  var cfg = window.GULSHAN_CONFIG;
  var sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY);

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var safeUrl = function (u) { return /^https?:\/\//i.test(u || '') ? u : ''; };

  var state = { cats: [], products: [], slides: [], settings: {}, cat: 'all', q: '' };
  var catName = {};

  /* ---------- helpers ---------- */
  function waNumber() {
    var n = String(state.settings.whatsapp || '923234220078').replace(/\D/g, '');
    if (n.indexOf('0') === 0) n = '92' + n.slice(1);
    return n;
  }
  function waLink(p) {
    var base = 'https://wa.me/' + waNumber();
    if (!p) return base + '?text=' + encodeURIComponent('Assalam o Alaikum! Mujhe aap ke products ke baare mein maloomat chahiye.');
    var lines = ['Assalam o Alaikum! Mujhe yeh product order karna hai:', '', '*' + p.name + '*'];
    if (p.brand) lines.push('Brand: ' + p.brand);
    lines.push('Price: ' + priceText(p));
    lines.push('', location.origin + location.pathname + '#p=' + p.id);
    return base + '?text=' + encodeURIComponent(lines.join('\n'));
  }
  function priceText(p) {
    var v = (p.price || '').trim();
    if (!v) return 'Contact for price';
    return /^[\d,.\s]+$/.test(v) ? 'Rs. ' + v : v;
  }
  function firstImg(p) { return (p.images && p.images[0]) || ''; }

  /* ---------- data ---------- */
  function load() {
    $('#grid').innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
    return Promise.all([
      sb.from('categories').select('*').order('sort_order').order('name'),
      sb.from('products').select('*').order('created_at', { ascending: false }),
      sb.from('slides').select('*').eq('active', true).order('sort_order'),
      sb.from('settings').select('*')
    ]).then(function (r) {
      state.cats = r[0].data || [];
      state.products = r[1].data || [];
      state.slides = r[2].data || [];
      (r[3].data || []).forEach(function (s) { state.settings[s.key] = s.value; });
      state.cats.forEach(function (c) { catName[c.id] = c.name; });
      if (r[1].error) { $('#grid').innerHTML = ''; $('#empty').hidden = false; $('#empty').textContent = 'Could not load products. Please refresh.'; }
      renderAll();
      openFromHash();
    });
  }

  /* ---------- render ---------- */
  function renderAll() { renderSettings(); renderHero(); renderCats(); renderProducts(); }

  function renderSettings() {
    var s = state.settings;
    var name = s.store_name || 'Gulshan ElectroGas & Sanitary Store';
    document.title = name + ' | Lahore';
    $('#fName').textContent = name; $('#fName2').textContent = name;
    $('#topAddress').textContent = s.address || '';
    var ph = s.phone || '';
    $('#topPhone').textContent = ph ? 'Call: ' + ph : '';
    $('#fAddress').textContent = s.address || '';
    var wa = waLink();
    ['#waHead', '#waFoot', '#waFloat'].forEach(function (id) { $(id).href = wa; });
    var waShow = '+' + waNumber();
    $('#fWa').textContent = waShow; $('#fWa').href = wa;
    $('#fPhone').textContent = ph; $('#fPhone').href = 'tel:' + ph.replace(/[^\d+]/g, '');
    $('#year').textContent = new Date().getFullYear();

    // logo with fallback to text
    var logo = $('#logo'), lt = $('#logoText');
    var src = safeUrl(s.logo_url);
    logo.onerror = function () { logo.hidden = true; lt.hidden = false; };
    logo.onload = function () { logo.hidden = false; lt.hidden = true; };
    if (src) { logo.src = src; var ic = document.querySelector('link[rel=icon]'); if (ic) ic.href = src; }

    var social = [
      ['facebook', 'Facebook', 'facebook'], ['instagram', 'Instagram', 'instagram'],
      ['tiktok', 'TikTok', 'tiktok'], ['google_maps', 'Google Maps', 'googlemaps']
    ];
    $('#social').innerHTML = social.filter(function (x) { return safeUrl(s[x[0]]); }).map(function (x) {
      return '<a href="' + esc(safeUrl(s[x[0]])) + '" target="_blank" rel="noopener" title="' + x[1] + '" aria-label="' + x[1] + '">' +
        '<img src="https://cdn.simpleicons.org/' + x[2] + '/ffffff" alt="' + x[1] + '"></a>';
    }).join('');
  }

  var heroTimer, heroIdx = 0;
  function renderHero() {
    var el = $('#hero'); clearInterval(heroTimer);
    var sl = state.slides;
    if (!sl.length) {
      el.innerHTML = '<div class="slide default active"><div class="slide-text"><span class="eyebrow">Since 1989</span>' +
        '<h1>Quality Electrical, Gas &amp; Sanitary Products</h1><p>Everything for your home projects at fair prices. Order easily on WhatsApp.</p>' +
        '<a class="btn" href="#products">Shop Now</a></div></div>';
      return;
    }
    el.style.setProperty('--mob-ratio', sl.every(function (x) { return safeUrl(x.mobile_image_url); }) ? '4 / 3' : '16 / 9');
    var html = sl.map(function (s, i) {
      var link = s.link && (/^#/.test(s.link) || safeUrl(s.link)) ? s.link : '';
      var txt = (s.title || s.subtitle || link) ?
        '<div class="slide-text">' + (s.title ? '<h2>' + esc(s.title) + '</h2>' : '') +
        (s.subtitle ? '<p>' + esc(s.subtitle) + '</p>' : '') +
        (link ? '<a class="btn" href="' + esc(link) + '">Shop Now</a>' : '') + '</div>' : '';
      var mob = safeUrl(s.mobile_image_url);
      return '<div class="slide' + (i ? '' : ' active') + (txt ? ' has-text' : '') + '"><picture>' +
        (mob ? '<source media="(max-width:820px)" srcset="' + esc(mob) + '">' : '') +
        '<img src="' + esc(s.image_url) + '" alt="' + esc(s.title || 'Banner') + '"' + (i ? ' loading="lazy"' : '') + '></picture>' + txt + '</div>';
    }).join('');
    if (sl.length > 1) {
      html += '<button class="arrow prev" aria-label="Previous">&#8249;</button><button class="arrow next" aria-label="Next">&#8250;</button><div class="dots">' +
        sl.map(function (_, i) { return '<button aria-label="Slide ' + (i + 1) + '"' + (i ? '' : ' class="on"') + ' data-i="' + i + '"></button>'; }).join('') + '</div>';
    }
    el.innerHTML = html; heroIdx = 0;
    if (sl.length < 2) return;
    function go(n) {
      var slides = el.querySelectorAll('.slide'), dots = el.querySelectorAll('.dots button');
      slides[heroIdx].classList.remove('active'); dots[heroIdx].classList.remove('on');
      heroIdx = (n + slides.length) % slides.length;
      slides[heroIdx].classList.add('active'); dots[heroIdx].classList.add('on');
    }
    function start() { clearInterval(heroTimer); heroTimer = setInterval(function () { go(heroIdx + 1); }, 5000); }
    el.querySelector('.prev').onclick = function () { go(heroIdx - 1); start(); };
    el.querySelector('.next').onclick = function () { go(heroIdx + 1); start(); };
    el.querySelectorAll('.dots button').forEach(function (b) { b.onclick = function () { go(+b.dataset.i); start(); }; });
    var x0 = null;
    el.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; start(); }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 40) go(heroIdx + (dx < 0 ? 1 : -1)); x0 = null;
    });
    start();
  }

  function renderCats() {
    var allIcon = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';
    var h = '<button class="cat-tile' + (state.cat === 'all' ? ' on' : '') + '" data-c="all"><span class="cat-img cat-all">' + allIcon + '</span><span class="cat-name">All</span></button>';
    state.cats.forEach(function (c) {
      var img = safeUrl(c.image_url);
      var inner = img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '<b>' + esc((c.name || '?').trim().charAt(0).toUpperCase()) + '</b>';
      h += '<button class="cat-tile' + (state.cat === c.id ? ' on' : '') + '" data-c="' + esc(c.id) + '"><span class="cat-img">' + inner + '</span><span class="cat-name">' + esc(c.name) + '</span></button>';
    });
    $('#cats').innerHTML = h;
    $('#catsSec').hidden = state.cats.length === 0;
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return state.products.filter(function (p) {
      if (state.cat !== 'all' && p.category_id !== state.cat) return false;
      if (!q) return true;
      var hay = [p.name, p.brand, p.description, catName[p.category_id]].join(' ').toLowerCase();
      return q.split(/\s+/).every(function (w) { return hay.indexOf(w) > -1; });
    });
  }

  function renderProducts() {
    var list = filtered();
    var title = state.q ? 'Results for "' + state.q + '"' : (state.cat === 'all' ? 'All Products' : (catName[state.cat] || 'Products'));
    $('#prodTitle').textContent = title;
    $('#count').textContent = list.length + (list.length === 1 ? ' product' : ' products');
    $('#empty').hidden = list.length > 0; $('#empty').textContent = 'No products found. Try another search or category.';
    $('#grid').innerHTML = list.map(function (p) {
      var img = firstImg(p);
      return '<article class="card" data-id="' + esc(p.id) + '"><div class="card-img">' +
        (img ? '<img src="' + esc(img) + '" alt="' + esc(p.name) + '" loading="lazy">' : '<span class="noimg">No image</span>') +
        (p.featured ? '<span class="badge">Featured</span>' : '') + '</div><div class="card-b">' +
        (catName[p.category_id] ? '<span class="card-cat">' + esc(catName[p.category_id]) + '</span>' : '') +
        '<h3 class="card-n">' + esc(p.name) + '</h3>' + (p.brand ? '<span class="card-br">' + esc(p.brand) + '</span>' : '') +
        '<span class="card-p">' + esc(priceText(p)) + '</span>' +
        '<a class="btn btn-wa" data-wa href="' + esc(waLink(p)) + '" target="_blank" rel="noopener">Order on WhatsApp</a></div></article>';
    }).join('');
  }

  /* ---------- modal ---------- */
  function openProduct(id, noHash) {
    var p = state.products.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var imgs = p.images && p.images.length ? p.images : [];
    function show(i) {
      $('#mImg').src = imgs[i] || ''; $('#mImg').alt = p.name;
      $('#mThumbs').querySelectorAll('button').forEach(function (b, k) { b.classList.toggle('on', k === i); });
    }
    $('#mCat').textContent = catName[p.category_id] || '';
    $('#mName').textContent = p.name;
    $('#mBrand').textContent = p.brand ? 'Brand: ' + p.brand : '';
    $('#mPrice').textContent = priceText(p);
    $('#mDesc').textContent = p.description || '';
    $('#mOrder').href = waLink(p);
    $('#mThumbs').innerHTML = imgs.length > 1 ? imgs.map(function (u, i) { return '<button data-i="' + i + '"><img src="' + esc(u) + '" alt=""></button>'; }).join('') : '';
    $('#mThumbs').onclick = function (e) { var b = e.target.closest('button'); if (b) show(+b.dataset.i); };
    $('.m-main').hidden = !imgs.length;
    show(0);
    $('#modal').hidden = false; document.body.style.overflow = 'hidden';
    if (!noHash) history.replaceState(null, '', '#p=' + id);
  }
  function closeModal() {
    $('#modal').hidden = true; document.body.style.overflow = '';
    if (location.hash.indexOf('#p=') === 0) history.replaceState(null, '', location.pathname + location.search);
  }
  function openFromHash() {
    var m = location.hash.match(/^#p=(.+)$/); if (m) openProduct(decodeURIComponent(m[1]), true);
  }

  /* ---------- events ---------- */
  $('#cats').addEventListener('click', function (e) {
    var b = e.target.closest('.cat-tile'); if (!b) return;
    state.cat = b.dataset.c; renderCats(); renderProducts();
    $('#products').scrollIntoView({ behavior: 'smooth' });
  });
  $('#grid').addEventListener('click', function (e) {
    if (e.target.closest('[data-wa]')) return;
    var c = e.target.closest('.card'); if (c) openProduct(c.dataset.id);
  });
  $('#modal').addEventListener('click', function (e) { if (e.target.hasAttribute('data-close')) closeModal(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

  var t;
  $('#search').addEventListener('input', function (e) {
    clearTimeout(t); var v = e.target.value;
    t = setTimeout(function () { state.q = v; renderProducts(); }, 180);
  });
  $('#searchForm').addEventListener('submit', function (e) {
    e.preventDefault(); state.q = $('#search').value; renderProducts();
    $('#products').scrollIntoView({ behavior: 'smooth' });
  });

  load();
})();
