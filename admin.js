(function () {
  'use strict';
  var cfg = window.GULSHAN_CONFIG;
  var sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY);
  var BUCKET = cfg.BUCKET || 'gulshan-images';

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var state = { tab: 'products', cats: [], products: [], slides: [], settings: {}, q: '' };

  /* ---------- UI helpers ---------- */
  function toast(msg, bad) {
    var t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, bad ? 6000 : 2600);
  }
  function dlg(html) {
    var d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = '<div class="dlg-box">' + html + '</div>';
    document.body.appendChild(d); d.close = function () { d.remove(); };
    return d;
  }
  function fail(err) {
    var m = (err && err.message) || String(err);
    if (/row-level security|permission|policy/i.test(m)) m = 'Permission denied. Please login with the owner account.';
    toast(m, true);
  }
  function busy(btn, on, label) {
    btn.disabled = on; if (label) btn.textContent = on ? 'Please wait...' : label;
  }
  function slugify(s) {
    var x = String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return x || ('cat-' + Date.now());
  }

  /* ---------- image tools ---------- */
  function compress(file, maxSide, type) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, maxSide / Math.max(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        var ctx = c.getContext('2d');
        if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { URL.revokeObjectURL(url); b ? resolve(b) : reject(new Error('Image convert failed')); }, type, 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not read image: ' + file.name)); };
      img.src = url;
    });
  }
  function uid() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2); }
  function upload(file, folder, keepPng) {
    var type = keepPng ? 'image/png' : 'image/jpeg', ext = keepPng ? 'png' : 'jpg';
    return compress(file, keepPng ? 800 : 1400, type).then(function (blob) {
      var path = folder + '/' + uid() + '.' + ext;
      return sb.storage.from(BUCKET).upload(path, blob, { contentType: type, cacheControl: '31536000' }).then(function (r) {
        if (r.error) throw r.error;
        return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      });
    });
  }
  function removeFiles(urls) {
    var marker = '/object/public/' + BUCKET + '/';
    var paths = (urls || []).map(function (u) { var i = String(u).indexOf(marker); return i > -1 ? decodeURIComponent(u.slice(i + marker.length)) : null; }).filter(Boolean);
    if (paths.length) sb.storage.from(BUCKET).remove(paths);
  }

  /* ---------- auth ---------- */
  function show(view) { $('#loginView').hidden = view !== 'login'; $('#appView').hidden = view !== 'app'; }

  function boot() {
    sb.auth.getSession().then(function (r) {
      if (r.data.session) enter(); else show('login');
    });
  }
  function enter() {
    sb.rpc('is_owner').then(function (r) {
      if (r.error || r.data !== true) {
        sb.auth.signOut(); show('login');
        $('#loginErr').textContent = 'This account is not the store owner.'; return;
      }
      show('app'); loadAll().then(render);
    });
  }
  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault(); var b = e.target.querySelector('button'); busy(b, true, 'Login'); $('#loginErr').textContent = '';
    sb.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#pass').value }).then(function (r) {
      busy(b, false, 'Login');
      if (r.error) { $('#loginErr').textContent = 'Wrong email or password.'; return; }
      $('#pass').value = ''; enter();
    });
  });
  $('#logout').addEventListener('click', function () { sb.auth.signOut().then(function () { show('login'); }); });

  /* ---------- data ---------- */
  function loadAll() {
    return Promise.all([
      sb.from('categories').select('*').order('sort_order').order('name'),
      sb.from('products').select('*').order('created_at', { ascending: false }),
      sb.from('slides').select('*').order('sort_order'),
      sb.from('settings').select('*')
    ]).then(function (r) {
      state.cats = r[0].data || []; state.products = r[1].data || []; state.slides = r[2].data || [];
      state.settings = {}; (r[3].data || []).forEach(function (s) { state.settings[s.key] = s.value; });
      var e = r[0].error || r[1].error || r[2].error || r[3].error;
      if (e) fail(e);
    });
  }
  function catNameOf(id) { var c = state.cats.filter(function (x) { return x.id === id; })[0]; return c ? c.name : '-'; }

  /* ---------- tabs ---------- */
  $('#tabs').addEventListener('click', function (e) {
    var b = e.target.closest('.tab'); if (!b) return;
    state.tab = b.dataset.t;
    document.querySelectorAll('.tab').forEach(function (x) { x.classList.toggle('on', x === b); });
    render();
  });
  function render() {
    $('#panel').onclick = null;
    ({ products: renderProducts, categories: renderCats, slides: renderSlides, settings: renderSettings })[state.tab]();
  }

  /* ================= PRODUCTS ================= */
  function renderProducts() {
    var q = state.q.toLowerCase();
    var list = state.products.filter(function (p) { return !q || (p.name + ' ' + (p.brand || '')).toLowerCase().indexOf(q) > -1; });
    var rows = list.map(function (p) {
      return '<tr><td>' + (p.images && p.images[0] ? '<img src="' + esc(p.images[0]) + '" alt="">' : '') + '</td>' +
        '<td><b>' + esc(p.name) + '</b><br><span class="hint">' + esc(p.brand || '') + '</span></td>' +
        '<td>' + esc(catNameOf(p.category_id)) + '</td><td>' + esc(p.price || '-') + '</td>' +
        '<td><span class="tag' + (p.published ? '' : ' off') + '">' + (p.published ? 'Visible' : 'Hidden') + '</span>' + (p.featured ? ' <span class="tag">Featured</span>' : '') + '</td>' +
        '<td><div class="acts"><button class="btn sm" data-edit="' + p.id + '">Edit</button>' +
        '<button class="btn sm btn-ghost" data-toggle="' + p.id + '">' + (p.published ? 'Hide' : 'Show') + '</button>' +
        '<button class="btn sm danger" data-del="' + p.id + '">Delete</button></div></td></tr>';
    }).join('');
    $('#panel').innerHTML = '<div class="panel-h"><h2>Products (' + state.products.length + ')</h2>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><input id="pq" placeholder="Search..." value="' + esc(state.q) + '" style="border:1.5px solid var(--line);border-radius:999px;padding:8px 14px">' +
      '<button class="btn" id="addP">+ Add Product</button></div></div>' +
      (list.length ? '<table class="tbl"><thead><tr><th></th><th>Name</th><th>Category</th><th>Price</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' :
        '<p class="hint">No products yet. Click "Add Product".</p>');
    $('#addP').onclick = function () { productForm(null); };
    $('#pq').oninput = function (e) { state.q = e.target.value; var pos = e.target.selectionStart; renderProducts(); var n = $('#pq'); n.focus(); n.setSelectionRange(pos, pos); };
    $('#panel').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.edit) productForm(state.products.filter(function (p) { return p.id === b.dataset.edit; })[0]);
      if (b.dataset.toggle) {
        var p = state.products.filter(function (x) { return x.id === b.dataset.toggle; })[0];
        sb.from('products').update({ published: !p.published }).eq('id', p.id).then(function (r) { if (r.error) return fail(r.error); p.published = !p.published; renderProducts(); });
      }
      if (b.dataset.del) {
        var d = state.products.filter(function (x) { return x.id === b.dataset.del; })[0];
        if (!confirm('Delete "' + d.name + '"? This cannot be undone.')) return;
        sb.from('products').delete().eq('id', d.id).then(function (r) {
          if (r.error) return fail(r.error);
          removeFiles(d.images); state.products = state.products.filter(function (x) { return x.id !== d.id; }); renderProducts(); toast('Product deleted');
        });
      }
    };
  }

  function productForm(p) {
    var isNew = !p; p = p || { name: '', brand: '', category_id: '', price: '', description: '', images: [], featured: false, published: true };
    var items = (p.images || []).map(function (u) { return { url: u, preview: u }; });
    var removed = [];
    var catOpts = '<option value="">- No category -</option>' + state.cats.map(function (c) {
      return '<option value="' + c.id + '"' + (c.id === p.category_id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
    var d = dlg('<h3>' + (isNew ? 'Add Product' : 'Edit Product') + '</h3><form id="pf"><div class="form-grid">' +
      '<div class="fld full"><label>Product name *</label><input name="name" required value="' + esc(p.name) + '"></div>' +
      '<div class="fld"><label>Brand</label><input name="brand" value="' + esc(p.brand || '') + '"></div>' +
      '<div class="fld"><label>Category</label><select name="category_id">' + catOpts + '</select></div>' +
      '<div class="fld"><label>Price (optional)</label><input name="price" placeholder="e.g. 4500 or Contact for price" value="' + esc(p.price || '') + '"></div>' +
      '<div class="fld"></div>' +
      '<div class="fld full"><label>Description</label><textarea name="description">' + esc(p.description || '') + '</textarea></div>' +
      '<div class="fld full"><label>Images (first image is the main one)</label><div class="imgs" id="imgs"></div>' +
      '<input type="file" id="files" accept="image/*" multiple><span class="hint">Tap an image to make it the main picture. Large photos are resized automatically.</span></div>' +
      '<label class="chk"><input type="checkbox" name="published"' + (p.published ? ' checked' : '') + '> Visible on website</label>' +
      '<label class="chk"><input type="checkbox" name="featured"' + (p.featured ? ' checked' : '') + '> Featured badge</label>' +
      '</div><div class="row-r"><button type="button" class="btn btn-ghost" id="cancel">Cancel</button><button class="btn" type="submit">Save</button></div></form>');

    function drawImgs() {
      $('#imgs', d).innerHTML = items.map(function (it, i) {
        return '<div class="imgbox"><img data-main="' + i + '" src="' + esc(it.preview) + '" alt="">' +
          '<button type="button" data-rm="' + i + '" aria-label="Remove">&times;</button>' + (i === 0 ? '<span class="first">MAIN</span>' : '') + '</div>';
      }).join('');
    }
    drawImgs();
    $('#imgs', d).onclick = function (e) {
      var rm = e.target.closest('[data-rm]'), mn = e.target.closest('[data-main]');
      if (rm) { var it = items.splice(+rm.dataset.rm, 1)[0]; if (it.url) removed.push(it.url); drawImgs(); }
      else if (mn && +mn.dataset.main > 0) { var m = items.splice(+mn.dataset.main, 1)[0]; items.unshift(m); drawImgs(); }
    };
    $('#files', d).onchange = function (e) {
      Array.prototype.forEach.call(e.target.files, function (f) { items.push({ file: f, preview: URL.createObjectURL(f) }); });
      e.target.value = ''; drawImgs();
    };
    $('#cancel', d).onclick = function () { d.close(); };
    $('#pf', d).onsubmit = function (e) {
      e.preventDefault(); var f = e.target, btn = f.querySelector('[type=submit]'); busy(btn, true, 'Save');
      var urls = [];
      items.reduce(function (chain, it) {
        return chain.then(function () {
          if (it.url) { urls.push(it.url); return; }
          return upload(it.file, 'products').then(function (u) { urls.push(u); });
        });
      }, Promise.resolve()).then(function () {
        var row = {
          name: f.name.value.trim(), brand: f.brand.value.trim() || null, category_id: f.category_id.value || null,
          price: f.price.value.trim() || null, description: f.description.value.trim() || null,
          images: urls, published: f.published.checked, featured: f.featured.checked
        };
        return isNew ? sb.from('products').insert(row).select().single() : sb.from('products').update(row).eq('id', p.id).select().single();
      }).then(function (r) {
        if (r.error) throw r.error;
        removeFiles(removed); d.close(); toast('Product saved'); return loadAll().then(render);
      }).catch(function (err) { busy(btn, false, 'Save'); fail(err); });
    };
  }

  /* ================= CATEGORIES ================= */
  function renderCats() {
    var rows = state.cats.map(function (c) {
      var n = state.products.filter(function (p) { return p.category_id === c.id; }).length;
      return '<tr><td>' + (c.image_url ? '<img src="' + esc(c.image_url) + '" alt="" style="border-radius:50%;object-fit:cover">' : '') + '</td><td><b>' + esc(c.name) + '</b></td><td>' + n + ' products</td><td>' + c.sort_order + '</td>' +
        '<td><div class="acts"><button class="btn sm" data-edit="' + c.id + '">Edit</button><button class="btn sm danger" data-del="' + c.id + '">Delete</button></div></td></tr>';
    }).join('');
    $('#panel').innerHTML = '<div class="panel-h"><h2>Categories (' + state.cats.length + ')</h2><button class="btn" id="addC">+ Add Category</button></div>' +
      (state.cats.length ? '<table class="tbl"><thead><tr><th></th><th>Name</th><th>Products</th><th>Order</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' :
        '<p class="hint">No categories yet. Example: Fans, Lighting, Cables, Geysers, Pipes, Fittings.</p>');
    $('#addC').onclick = function () { catForm(null); };
    $('#panel').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.edit) catForm(state.cats.filter(function (c) { return c.id === b.dataset.edit; })[0]);
      if (b.dataset.del) {
        var c = state.cats.filter(function (x) { return x.id === b.dataset.del; })[0];
        if (!confirm('Delete category "' + c.name + '"? Its products will stay but have no category.')) return;
        sb.from('categories').delete().eq('id', c.id).then(function (r) { if (r.error) return fail(r.error); toast('Category deleted'); loadAll().then(render); });
      }
    };
  }
  function catForm(c) {
    var isNew = !c; c = c || { name: '', sort_order: state.cats.length + 1, image_url: '' };
    var d = dlg('<h3>' + (isNew ? 'Add Category' : 'Edit Category') + '</h3><form id="cf">' +
      '<div class="fld"><label>Category name *</label><input name="name" required value="' + esc(c.name) + '"></div>' +
      '<div class="fld"><label>Category picture (optional)</label>' +
      (c.image_url ? '<img src="' + esc(c.image_url) + '" alt="" style="width:96px;height:96px;border-radius:50%;object-fit:cover;margin-bottom:6px;border:1px solid var(--line)">' : '') +
      (c.image_url ? '<label class="chk"><input type="checkbox" name="rm_img"> Remove picture</label>' : '') +
      '<input type="file" name="file" accept="image/*"><span class="hint">Best size: 600 x 600 px (square). It shows as a round picture with the name below.</span></div>' +
      '<div class="fld"><label>Display order</label><input name="sort_order" type="number" value="' + esc(c.sort_order) + '"></div>' +
      '<div class="row-r"><button type="button" class="btn btn-ghost" id="cancel">Cancel</button><button class="btn" type="submit">Save</button></div></form>');
    $('#cancel', d).onclick = function () { d.close(); };
    $('#cf', d).onsubmit = function (e) {
      e.preventDefault(); var f = e.target, btn = f.querySelector('[type=submit]'); busy(btn, true, 'Save');
      var file = f.file.files[0], rm = !!(f.rm_img && f.rm_img.checked), old = c.image_url;
      var put = file ? compress(file, 600, 'image/jpeg').then(function (blob) {
        var path = 'categories/' + uid() + '.jpg';
        return sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }).then(function (r) {
          if (r.error) throw r.error; return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
        });
      }) : Promise.resolve(rm ? null : undefined);
      put.then(function (url) {
        var row = { name: f.name.value.trim(), sort_order: parseInt(f.sort_order.value, 10) || 0 };
        if (url !== undefined) row.image_url = url;
        if (isNew) row.slug = slugify(row.name) + '-' + Math.random().toString(36).slice(2, 6);
        return (isNew ? sb.from('categories').insert(row) : sb.from('categories').update(row).eq('id', c.id));
      }).then(function (r) {
        if (r.error) throw r.error;
        if ((file || rm) && old) removeFiles([old]);
        d.close(); toast('Category saved'); loadAll().then(render);
      }).catch(function (err) {
        busy(btn, false, 'Save');
        fail(/image_url/.test((err && err.message) || '') ? new Error('Database needs the category picture update. Run the category SQL in Supabase SQL Editor first.') : err);
      });
    };
  }

  /* ================= SLIDESHOW ================= */
  function renderSlides() {
    var rows = state.slides.map(function (s) {
      return '<tr><td><img class="slide-prev" src="' + esc(s.image_url) + '" alt=""><br><span class="hint">' + (s.mobile_image_url ? 'Mobile banner: yes' : 'Mobile banner: no') + '</span></td><td><b>' + esc(s.title || '-') + '</b><br><span class="hint">' + esc(s.subtitle || '') + '</span></td>' +
        '<td>' + s.sort_order + '</td><td><span class="tag' + (s.active ? '' : ' off') + '">' + (s.active ? 'Active' : 'Hidden') + '</span></td>' +
        '<td><div class="acts"><button class="btn sm" data-edit="' + s.id + '">Edit</button><button class="btn sm danger" data-del="' + s.id + '">Delete</button></div></td></tr>';
    }).join('');
    $('#panel').innerHTML = '<div class="panel-h"><h2>Slideshow Banners (' + state.slides.length + ')</h2><button class="btn" id="addS">+ Add Banner</button></div>' +
      '<p class="hint" style="margin-bottom:10px">Desktop banner: 1600 x 600 px. Mobile banner: 1200 x 900 px. Text is optional.</p>' +
      (state.slides.length ? '<table class="tbl"><thead><tr><th>Banner</th><th>Text</th><th>Order</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p class="hint">No banners yet. The site shows a default blue banner until you add one.</p>');
    $('#addS').onclick = function () { slideForm(null); };
    $('#panel').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.edit) slideForm(state.slides.filter(function (s) { return s.id === b.dataset.edit; })[0]);
      if (b.dataset.del) {
        var s = state.slides.filter(function (x) { return x.id === b.dataset.del; })[0];
        if (!confirm('Delete this banner?')) return;
        sb.from('slides').delete().eq('id', s.id).then(function (r) { if (r.error) return fail(r.error); removeFiles([s.image_url, s.mobile_image_url]); toast('Banner deleted'); loadAll().then(render); });
      }
    };
  }
  function slideForm(s) {
    var isNew = !s; s = s || { image_url: '', mobile_image_url: '', title: '', subtitle: '', link: '', sort_order: state.slides.length + 1, active: true };
    var prev = function (u) { return u ? '<img class="slide-prev" style="width:100%;height:auto;max-height:160px;object-fit:cover;margin-bottom:6px" src="' + esc(u) + '" alt="">' : ''; };
    var d = dlg('<h3>' + (isNew ? 'Add Banner' : 'Edit Banner') + '</h3><form id="sf">' +
      '<div class="fld"><label>Desktop banner (wide)' + (isNew ? ' *' : '') + '</label>' + prev(s.image_url) +
      '<input type="file" name="file" accept="image/*"' + (isNew ? ' required' : '') + '><span class="hint">Best size: 1600 x 600 px</span></div>' +
      '<div class="fld"><label>Mobile banner (optional)</label>' + prev(s.mobile_image_url) +
      (s.mobile_image_url ? '<label class="chk"><input type="checkbox" name="rm_mobile"> Remove mobile banner</label>' : '') +
      '<input type="file" name="mfile" accept="image/*"><span class="hint">Best size: 1200 x 900 px (4:3). If empty, the desktop banner is used on phones.</span></div>' +
      '<div class="fld"><label>Title (optional)</label><input name="title" value="' + esc(s.title || '') + '"></div>' +
      '<div class="fld"><label>Subtitle (optional)</label><input name="subtitle" value="' + esc(s.subtitle || '') + '"></div>' +
      '<div class="fld"><label>Button link (optional)</label><input name="link" placeholder="#products or https://..." value="' + esc(s.link || '') + '"></div>' +
      '<div class="fld"><label>Display order</label><input name="sort_order" type="number" value="' + esc(s.sort_order) + '"></div>' +
      '<label class="chk"><input type="checkbox" name="active"' + (s.active ? ' checked' : '') + '> Show on website</label>' +
      '<div class="row-r"><button type="button" class="btn btn-ghost" id="cancel">Cancel</button><button class="btn" type="submit">Save</button></div></form>');
    $('#cancel', d).onclick = function () { d.close(); };
    function putBanner(file, maxSide, sub) {
      return compress(file, maxSide, 'image/jpeg').then(function (blob) {
        var path = 'slides/' + sub + uid() + '.jpg';
        return sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }).then(function (r) {
          if (r.error) throw r.error; return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
        });
      });
    }
    $('#sf', d).onsubmit = function (e) {
      e.preventDefault(); var f = e.target, btn = f.querySelector('[type=submit]'); busy(btn, true, 'Save');
      var file = f.file.files[0], mfile = f.mfile.files[0], rmM = !!(f.rm_mobile && f.rm_mobile.checked);
      var oldD = s.image_url, oldM = s.mobile_image_url, drop = [];
      Promise.resolve(file ? putBanner(file, 1800, '') : oldD).then(function (durl) {
        return Promise.resolve(mfile ? putBanner(mfile, 1400, 'm-') : (rmM ? null : (oldM || null))).then(function (murl) {
          var row = { image_url: durl, mobile_image_url: murl, title: f.title.value.trim() || null, subtitle: f.subtitle.value.trim() || null,
            link: f.link.value.trim() || null, sort_order: parseInt(f.sort_order.value, 10) || 0, active: f.active.checked };
          return isNew ? sb.from('slides').insert(row) : sb.from('slides').update(row).eq('id', s.id);
        });
      }).then(function (r) {
        if (r.error) throw r.error;
        if (file && oldD) drop.push(oldD);
        if ((mfile || rmM) && oldM) drop.push(oldM);
        removeFiles(drop);
        d.close(); toast('Banner saved'); loadAll().then(render);
      }).catch(function (err) {
        busy(btn, false, 'Save');
        fail(/mobile_image_url/.test((err && err.message) || '') ? new Error('Database needs the mobile banner update. Run add-mobile-banner.sql in Supabase SQL Editor first.') : err);
      });
    };
  }

  /* ================= SETTINGS ================= */
  var FIELDS = [
    ['store_name', 'Store name'], ['address', 'Address'], ['whatsapp', 'WhatsApp number (e.g. 03234220078)'], ['phone', 'Phone number'],
    ['facebook', 'Facebook link'], ['instagram', 'Instagram link'], ['tiktok', 'TikTok link'], ['google_maps', 'Google Maps link']
  ];
  function renderSettings() {
    var s = state.settings;
    $('#panel').innerHTML = '<div class="panel-h"><h2>Website Settings</h2></div><form id="setf"><div class="form-grid">' +
      '<div class="fld full"><label>Logo (PNG with transparent background is best)</label>' +
      (s.logo_url ? '<img id="lp" src="' + esc(s.logo_url) + '" alt="" style="height:70px;width:auto;margin-bottom:8px;object-fit:contain">' : '') +
      '<input type="file" id="logoFile" accept="image/*"></div>' +
      FIELDS.map(function (f) { return '<div class="fld' + (f[0] === 'address' ? ' full' : '') + '"><label>' + f[1] + '</label><input name="' + f[0] + '" value="' + esc(s[f[0]] || '') + '"></div>'; }).join('') +
      '</div><div class="err" id="setErr"></div><div class="row-r"><button class="btn" type="submit">Save Settings</button></div></form>';
    $('#setf').onsubmit = function (e) {
      e.preventDefault(); var f = e.target, btn = f.querySelector('[type=submit]'); busy(btn, true, 'Save Settings');
      var file = $('#logoFile').files[0], oldLogo = s.logo_url;
      Promise.resolve(file ? upload(file, 'logo', true) : oldLogo).then(function (logoUrl) {
        var rows = FIELDS.map(function (x) { return { key: x[0], value: f[x[0]].value.trim() }; });
        rows.push({ key: 'logo_url', value: logoUrl || '' });
        return sb.from('settings').upsert(rows).then(function (r) { if (r.error) throw r.error; if (file && oldLogo) removeFiles([oldLogo]); });
      }).then(function () { toast('Settings saved'); return loadAll().then(render); })
        .catch(function (err) { busy(btn, false, 'Save Settings'); fail(err); });
    };
  }

  boot();
})();
