// CORVO admin panel. Reads the catalogue (assets/js/products.js) from GitHub, lets you edit products,
// photos and category covers in the browser, then publishes everything as one commit. GitHub Pages
// rebuilds the store from that commit within a minute or two.
(() => {
  const REPO = { owner: "usamamughal0033", name: "CORVO-OFFICIAL", branch: "main" };
  const CATALOG = "assets/js/products.js";
  const IMG_DIR = "assets/img/products";
  const TOKEN_KEY = "corvo-admin-token";
  const MIN_W = 1200, MIN_H = 1600, MAX_SIDE = 3200, QUALITY = 0.82; // uploads are shrunk, never cropped, but stay big enough to fill a 1200 x 1600 card

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // New Arrivals: each piece is new for 3 months from its own upload date (p.added). Keep in step with main.js.
  const NEW_MONTHS = 3;
  const newUntil = (added) => { const d = new Date(added); d.setMonth(d.getMonth() + NEW_MONTHS); return d; };
  const isNew = (p) => !!p.added && new Date() < newUntil(p.added);
  const dayLabel = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const dayValue = (added) => { if (!added) return ""; const d = new Date(added); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  let token = "";
  let catalog = null;          // { categories, products }
  let header = "";             // text of products.js around the JSON, kept as is
  let headSha = "";            // commit the catalogue was loaded from
  const uploads = new Map();   // new image path -> base64 JPEG (not on GitHub yet)
  const previews = new Map();  // published this session; shown from memory until GitHub Pages rebuilds
  const deletes = new Set();   // image paths to remove from GitHub on publish
  const changed = new Set();   // product ids edited since the last publish
  let coversChanged = false;
  let dirty = false;

  // ---------- GitHub API ----------
  const api = async (path, opts = {}) => {
    const res = await fetch(`https://api.github.com/repos/${REPO.owner}/${REPO.name}${path}`, {
      ...opts,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: opts.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(opts.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    if (!res.ok) {
      const msg = (await res.json().catch(() => ({}))).message || res.statusText;
      throw new Error(`${res.status} ${msg}`);
    }
    return opts.raw ? res.text() : res.json();
  };

  // ---------- catalogue file ----------
  const parseCatalog = (text) => {
    const a = text.indexOf("/*DATA*/"), b = text.indexOf("/*END*/");
    if (a < 0 || b < 0) throw new Error("products.js is missing its /*DATA*/ … /*END*/ markers.");
    header = [text.slice(0, a + 8), text.slice(b)];
    return JSON.parse(text.slice(a + 8, b));
  };
  // One category / product per line keeps GitHub diffs readable.
  const serialize = () => {
    const line = (o) => JSON.stringify(o);
    const body = `{\n"categories": [\n${catalog.categories.map(line).join(",\n")}\n],\n"products": [\n${catalog.products.map(line).join(",\n")}\n]\n}`;
    return header[0] + body + header[1];
  };

  const load = async () => {
    setStatus("Loading catalogue…");
    const ref = await api(`/git/ref/heads/${REPO.branch}`);
    headSha = ref.object.sha;
    catalog = parseCatalog(await api(`/contents/${CATALOG}?ref=${headSha}`, { raw: true }));
    uploads.clear(); deletes.clear(); changed.clear(); coversChanged = false;
    setDirty(false);
    renderChips(); renderGrid(); renderCovers();
  };

  // ---------- helpers ----------
  const cats = () => catalog.categories;
  const catBySlug = (slug) => cats().find((c) => c.slug === slug);
  const productById = (id) => catalog.products.find((p) => p.id === id);
  const src = (path) => {
    const b64 = uploads.get(path) || previews.get(path);
    return b64 ? `data:image/jpeg;base64,${b64}` : path;
  };
  const byNewest = (list) => list.map((p, i) => [p, i])
    .sort(([a, i], [b, j]) => (b.added || "").localeCompare(a.added || "") || i - j)
    .map(([p]) => p);
  // Zoom, position and rotation are settings next to the photo (see frame.js); the photo file never changes.
  const F = window.corvoFrame;
  const frameOf = (p, path) => (p.frames || {})[path];
  const photo = (path, frame, attrs = "") => F.html(esc(src(path)), frame, `alt="" ${attrs}`);
  const setFrame = (owner, key, path, f) => {
    owner[key] = owner[key] || {};
    f ? (owner[key][path] = f) : delete owner[key][path];
    if (!Object.keys(owner[key]).length) delete owner[key];
  };
  const nextId = (cat) => {
    const nums = catalog.products.filter((p) => p.id.startsWith(`${cat.prefix}-`)).map((p) => parseInt(p.id.split("-")[1], 10) || 0);
    return `${cat.prefix}-${String(Math.max(0, ...nums) + 1).padStart(3, "0")}`;
  };
  const stamp = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const newPath = (id) => `${IMG_DIR}/${id}-${stamp()}.jpg`;

  const toast = (msg, bad = false) => {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.toggle("bad", bad);
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (t.hidden = true), bad ? 6000 : 2800);
  };
  const setStatus = (msg, cls = "") => { const s = $("#status"); s.textContent = msg; s.className = `status ${cls}`; };
  const setDirty = (on) => {
    dirty = on;
    const n = changed.size + (coversChanged ? 1 : 0);
    $("#publish").disabled = !on;
    $("#publish").textContent = on ? `Publish changes (${n})` : "Publish changes";
    setStatus(on ? "Unpublished changes" : "All changes are live", on ? "dirty" : "");
  };

  // Drop a photo the store no longer uses: new ones are just forgotten, published ones are deleted on GitHub.
  const discard = (path) => {
    if (uploads.has(path)) uploads.delete(path);
    else deletes.add(path);
  };

  // ---------- images: resize uploads, rotate setting ----------
  const loadImage = (url) => new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => fail(new Error("Couldn't read this image. Use a JPG or PNG (iPhone HEIC photos: export as JPG first)."));
    im.src = url;
  });
  const toJpeg = (im) => {
    const w = im.naturalWidth, h = im.naturalHeight;
    const fit = Math.min(1, Math.max(MIN_W / w, MIN_H / h), MAX_SIDE / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.round(im.naturalWidth * fit); c.height = Math.round(im.naturalHeight * fit);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", QUALITY).split(",")[1];
  };
  const fileToJpeg = (file) => new Promise((ok, fail) => {
    const url = URL.createObjectURL(file);
    loadImage(url).then((im) => ok(toJpeg(im))).catch(fail).finally(() => URL.revokeObjectURL(url));
  });
  const aspectOf = async (path) => {
    const im = await loadImage(src(path));
    return Math.round((im.naturalWidth / im.naturalHeight) * 1e4) / 1e4;
  };
  // Quarter turn clockwise, keeping the zoom and the same spot in view. Four turns end where they started.
  const turn = ([z, x, y, t, a]) => [z, Math.round((100 - y) * 10) / 10, x, (t + 1) % 4, a];
  const isPlain = ([z, x, y, t]) => z === 1 && x === 50 && y === 50 && !t;
  const turnFrame = async (path, f = [1, 50, 50]) => {
    const next = turn([f[0], f[1], f[2], f[3] || 0, await aspectOf(path)]);
    return isPlain(next) ? null : next;
  };

  // ---------- product list ----------
  let filter = "all";
  const renderChips = () => {
    $("#catChips").innerHTML = [{ slug: "all", name: "All" }, ...cats()]
      .map((c) => `<button data-c="${c.slug}" class="${filter === c.slug ? "on" : ""}">${esc(c.name.replace("CORVO ", ""))}</button>`).join("");
  };
  const renderGrid = () => {
    const q = $("#search").value.trim().toLowerCase();
    const list = byNewest(catalog.products).filter((p) =>
      (filter === "all" || p.cat === filter) && (!q || p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)));
    $("#grid").innerHTML = list.length ? list.map((p) => `
      <button class="tile" data-id="${p.id}">
        <span class="tile-img">${p.images[0] ? `${photo(p.images[0], frameOf(p, p.images[0]), 'loading="lazy"')}` : ""}
          ${p.sold ? '<span class="badge">Sold</span>' : isNew(p) ? '<span class="badge new">New</span>' : ""}
          ${changed.has(p.id) ? '<span class="badge changed">Edited</span>' : ""}</span>
        <b>${esc(p.name)}</b>
        <small>${p.id} · Rs ${p.price ?? ""} ${isNew(p) ? ` · new until ${dayLabel(newUntil(p.added))}` : ""}</small>
      </button>`).join("") : '<p class="empty">No products match.</p>';
  };

  // ---------- editor ----------
  let draft = null;     // working copy of the product being edited
  let fresh = false;     // true while a new product is being added

  const openEditor = (p, adding = false) => {
    fresh = adding;
    draft = JSON.parse(JSON.stringify(p));
    draft.details = draft.details || {};
    $("#edTitle").textContent = fresh ? "New product" : `Edit ${p.id}`;
    $("#edCat").innerHTML = cats().map((c) => `<option value="${c.slug}">${esc(c.name)}</option>`).join("");
    $("#edCat").value = draft.cat;
    $("#edCat").disabled = !fresh; // the code depends on the category, so it is fixed once published
    $("#edId").value = draft.id;
    $("#edName").value = draft.name;
    $("#edPrice").value = draft.price ?? "";
    $("#edSold").value = draft.sold ? "yes" : "no";
    $("#edAdded").value = dayValue(draft.added);
    showTimer();
    $("#edNote").value = draft.note || "";
    $("#edDelete").hidden = fresh;
    $("#edErr").hidden = true;
    renderFields();
    renderPhotos();
    $("#editor").hidden = false;
    document.body.style.overflow = "hidden";
    setTimeout(() => $("#edName").focus(), 50);
  };
  const showTimer = () => {
    const day = $("#edAdded").value;
    const until = day && newUntil(`${day}T12:00`);
    $("#edTimer").textContent = !day ? "Not in New Arrivals"
      : new Date() < until ? `In New Arrivals until ${dayLabel(until)}` : `Left New Arrivals on ${dayLabel(until)}`;
  };
  $("#edAdded").addEventListener("input", showTimer);
  const closeEditor = () => {
    // Closing without saving: forget photos added in this edit that no saved product uses.
    if (draft) {
      [...draft.images, ...(draft.removed || [])].forEach((path) => {
        if (uploads.has(path) && !catalog.products.some((p) => p.images.includes(path))) uploads.delete(path);
      });
    }
    draft = null;
    $("#editor").hidden = true;
    document.body.style.overflow = "";
  };

  // Detail fields come from the category (Waist for bottoms, Metal for jewelry, …). Size and condition
  // are stored on the product itself, the rest in product.details.
  const readFields = () => {
    $("#edFields").querySelectorAll("input").forEach((inp) => {
      const k = inp.dataset.key, v = inp.value.trim();
      if (k === "size" || k === "condition") draft[k] = v;
      else if (v) draft.details[k] = v;
      else delete draft.details[k];
    });
  };
  const renderFields = () => {
    const cat = catBySlug(draft.cat);
    $("#edFields").innerHTML = cat.fields.map((f) => {
      const v = f.key === "size" || f.key === "condition" ? draft[f.key] : draft.details[f.key];
      return `<label>${esc(f.label)}<input data-key="${f.key}" value="${esc(v || "")}" placeholder="${f.key === "condition" ? "e.g. 9/10, no flaws" : ""}"></label>`;
    }).join("");
  };

  const renderPhotos = () => {
    const n = draft.images.length;
    $("#edPhotos").innerHTML = n ? draft.images.map((path, i) => `
      <div class="photo ${i === 0 ? "main" : ""}" data-i="${i}">
        ${i === 0 ? '<span class="photo-tag">Main</span>' : ""}
        <span class="photo-img" data-act="fit" title="Zoom / move">${photo(path, frameOf(draft, path))}</span>
        <div class="photo-tools">
          <button type="button" data-act="fit" title="Zoom / move in frame">⤢</button>
          <button type="button" data-act="left" title="Move left" ${i === 0 ? "disabled" : ""}>←</button>
          <button type="button" data-act="right" title="Move right" ${i === n - 1 ? "disabled" : ""}>→</button>
          <button type="button" data-act="main" title="Make main photo" ${i === 0 ? "disabled" : ""}>★</button>
          <button type="button" data-act="rotate" title="Rotate 90° right">⟳</button>
          <button type="button" data-act="del" class="del" title="Remove photo">✕</button>
        </div>
      </div>`).join("") : '<p class="empty">No photos yet. Add at least one.</p>';
  };

  $("#edPhotos").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const box = b.closest(".photo"), i = Number(box.dataset.i), imgs = draft.images;
    const act = b.dataset.act;
    if (act === "fit") {
      const path = imgs[i];
      return openFramer(path, frameOf(draft, path), (f) => { setFrame(draft, "frames", path, f); renderPhotos(); },
        (f) => {
          const p = formProduct();
          setFrame(p, "frames", path, f);
          previewProduct(p, i);
        });
    }
    if (act === "left") [imgs[i - 1], imgs[i]] = [imgs[i], imgs[i - 1]];
    if (act === "right") [imgs[i + 1], imgs[i]] = [imgs[i], imgs[i + 1]];
    if (act === "main") imgs.unshift(imgs.splice(i, 1)[0]);
    if (act === "del") {
      draft.removed = [...(draft.removed || []), imgs.splice(i, 1)[0]];
    }
    if (act === "rotate") {
      box.classList.add("busy");
      try {
        const path = imgs[i], d = draft;
        const f = await turnFrame(path, frameOf(d, path));
        if (draft !== d) return; // editor closed meanwhile
        setFrame(d, "frames", path, f);
      } catch (err) {
        toast(err.message, true);
      }
    }
    renderPhotos();
  });

  // ---------- Fit tool: zoom, drag and turn a photo inside its frame ----------
  // On screen 100% always means "the whole photo is visible". `fill` is how much bigger the photo must be
  // to cover the frame; the saved zoom is 0 at 100%, 1 at `fill`, and grows from there.
  const ZOOM_MAX = 4;
  let fr = null; // { f: [zoom, x, y, turns, aspect], onSave }
  const frImg = $("#frImg"), frFrame = $("#frFrame");
  const fillOf = () => {
    const r = F.shape(fr.f[3], fr.f[4]) / (frFrame.clientWidth / frFrame.clientHeight);
    const k = Math.max(r, 1 / r);
    return k < 1.01 ? 1 : k; // same shape as the frame: whole and filled are the same thing
  };
  const shown = () => { const k = fillOf(), z = fr.f[0]; return z >= 1 ? z * k : 1 + (k - 1) * z; };
  const drawFramer = () => {
    frImg.style.cssText = F.css(fr.f);
    const s = shown();
    $("#frZoom").max = ZOOM_MAX * fillOf();
    $("#frZoom").value = s;
    $("#frPct").textContent = `${Math.round(s * 100)}%`;
    $("#frOut").disabled = s <= 1.001;
  };
  // tall: the frame has the shape of a Categories carousel panel instead of a 3:4 product card.
  // preview(frame): shows the store with the framing as it is right now, before pressing Done.
  const openFramer = async (path, frame, onSave, preview, tall = false) => {
    try {
      const aspect = await aspectOf(path);
      const [z, x, y, t = 0] = frame || [1, 50, 50];
      fr = { f: [z, x, y, t, aspect], onSave, preview };
      frFrame.classList.toggle("tall", tall);
      frImg.src = src(path);
      $("#framer").hidden = false;
      drawFramer();
    } catch (err) {
      toast(err.message, true);
    }
  };
  const frameNow = () => {
    const r = (n) => Math.round(n * 10) / 10;
    const [z, x, y, t, a] = fr.f;
    const f = [z, r(x), r(y), t, a];
    return isPlain(f) ? null : f;
  };
  const setZoom = (s) => {
    const k = fillOf();
    s = Math.min(ZOOM_MAX * k, Math.max(1, s));
    fr.f[0] = Math.round((s >= k ? s / k : (s - 1) / (k - 1)) * 1000) / 1000;
    drawFramer();
  };
  const closeFramer = (save) => {
    const done = fr;
    const f = done && frameNow();
    fr = null;
    $("#framer").hidden = true;
    if (save && done) done.onSave(f);
  };
  $("#frZoom").addEventListener("input", (e) => setZoom(Number(e.target.value)));
  $("#frIn").addEventListener("click", () => setZoom(shown() + 0.1));
  $("#frOut").addEventListener("click", () => setZoom(shown() - 0.1));
  $("#frFull").addEventListener("click", () => { fr.f[1] = fr.f[2] = 50; setZoom(1); });
  $("#frFill").addEventListener("click", () => { fr.f[1] = fr.f[2] = 50; setZoom(fillOf()); });
  $("#frTurn").addEventListener("click", () => { fr.f = turn(fr.f); drawFramer(); });
  $("#frReset").addEventListener("click", () => { fr.f = [1, 50, 50, 0, fr.f[4]]; setZoom(1); });
  $("#frDone").addEventListener("click", () => closeFramer(true));
  $("#frPreview").addEventListener("click", () => fr.preview(frameNow()));
  $("#framer").addEventListener("click", (e) => { if (e.target.closest("[data-fclose]")) closeFramer(false); });
  frFrame.addEventListener("wheel", (e) => { e.preventDefault(); setZoom(shown() - e.deltaY * 0.002); }, { passive: false });
  // Dragging moves the photo with the finger. Position is a % of the room between photo and frame, whether
  // the photo spills out (room below 0) or leaves empty space (above 0).
  const pts = new Map();
  let pinch = 0;
  frFrame.addEventListener("pointerdown", (e) => {
    frFrame.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    pinch = 0;
  });
  frFrame.addEventListener("pointermove", (e) => {
    if (!fr || !pts.has(e.pointerId)) return;
    const [px, py] = pts.get(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { // two fingers: pinch to zoom
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) setZoom(shown() * (d / pinch));
      pinch = d;
      return;
    }
    const W = frFrame.clientWidth, H = frFrame.clientHeight;
    const a = F.shape(fr.f[3], fr.f[4]), s = shown();
    const w = Math.min(W, H * a) * s, h = w / a;
    const slide = (pos, by, room) => (Math.abs(room) > 1 ? Math.min(100, Math.max(0, pos + (by / room) * 100)) : pos);
    fr.f[1] = slide(fr.f[1], e.clientX - px, W - w);
    fr.f[2] = slide(fr.f[2], e.clientY - py, H - h);
    drawFramer();
  });
  const lift = (e) => { pts.delete(e.pointerId); pinch = 0; };
  frFrame.addEventListener("pointerup", lift);
  frFrame.addEventListener("pointercancel", lift);

  $("#edUpload").addEventListener("change", async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    for (const f of files) {
      try {
        const path = newPath(draft.id);
        uploads.set(path, await fileToJpeg(f));
        draft.images.push(path);
        renderPhotos();
      } catch (err) {
        toast(`${f.name}: ${err.message}`, true);
      }
    }
  });

  $("#edCat").addEventListener("change", () => {
    readFields();
    draft.cat = $("#edCat").value;
    draft.id = nextId(catBySlug(draft.cat));
    $("#edId").value = draft.id;
    renderFields();
  });

  const readForm = () => {
    readFields();
    draft.name = $("#edName").value.trim();
    const priceVal = $("#edPrice").value.trim();
    draft.price = priceVal === "" ? null : Number(priceVal);
    draft.sold = $("#edSold").value === "yes";
    // Same day: keep the exact upload time. Another day: the 3 months start again from noon that day.
    const day = $("#edAdded").value;
    if (day !== dayValue(draft.added)) draft.added = day ? new Date(`${day}T12:00`).toISOString() : "";
    delete draft.drop; // old monthly drops
    draft.note = $("#edNote").value.trim();
  };
  // Copy of the product as the form shows it now, for the preview.
  const formProduct = () => {
    readForm();
    const p = JSON.parse(JSON.stringify(draft));
    delete p.removed;
    if (!p.name) p.name = "Product name";
    return p;
  };
  $("#edPreview").addEventListener("click", () => {
    if (!draft.images.length) return toast("Add at least one photo to see the preview.", true);
    previewProduct(formProduct());
  });

  $("#editForm").addEventListener("submit", (e) => {
    e.preventDefault();
    readForm();
    const err = $("#edErr");
    if (!draft.name) { err.textContent = "Give the product a name."; err.hidden = false; return; }
    if (!draft.images.length) { err.textContent = "Add at least one photo."; err.hidden = false; return; }
    if (draft.frames) {
      Object.keys(draft.frames).forEach((k) => draft.images.includes(k) || delete draft.frames[k]);
      if (!Object.keys(draft.frames).length) delete draft.frames;
    }

    // Photos removed in this edit: delete them unless another product or a cover still uses them.
    (draft.removed || []).forEach((path) => {
      if (draft.images.includes(path)) return;
      const usedElsewhere = catalog.products.some((p) => p.id !== draft.id && p.images.includes(path));
      if (!usedElsewhere) { discard(path); dropCover(path); }
    });
    delete draft.removed;

    if (fresh) catalog.products.push(draft);
    else catalog.products[catalog.products.findIndex((p) => p.id === draft.id)] = draft;
    changed.add(draft.id);
    fresh = false;
    const id = draft.id;
    draft = null;
    closeEditor();
    setDirty(true);
    renderGrid(); renderCovers();
    toast(`${id} saved. Press Publish to put it live.`);
  });

  $("#edDelete").addEventListener("click", () => {
    if (!confirm(`Delete ${draft.id} "${draft.name}" and its photos from the store? This goes live when you publish.`)) return;
    const p = productById(draft.id);
    p.images.forEach((path) => { discard(path); dropCover(path); });
    (draft.images || []).forEach((path) => uploads.has(path) && uploads.delete(path));
    catalog.products = catalog.products.filter((x) => x.id !== p.id);
    changed.add(p.id);
    draft = null;
    closeEditor();
    setDirty(true);
    renderGrid(); renderCovers();
    toast(`${p.id} deleted. Press Publish to update the store.`);
  });

  $("#newProduct").addEventListener("click", () => {
    const cat = catBySlug(filter) || cats()[0];
    openEditor({
      id: nextId(cat), cat: cat.slug, name: "", price: 5000, size: "", condition: "", details: {}, note: "",
      sold: false, added: new Date().toISOString(), ig: "", images: [],
    }, true);
  });

  $("#editor").addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) closeEditor();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#preview").hidden) closePreview();
    else if (!$("#framer").hidden) closeFramer(false);
    else if (!$("#editor").hidden) closeEditor();
  });

  // ---------- category covers ----------
  // coverFrames: each cover's own zoom / rotation, separate from the product's.
  const removeCover = (c, i) => {
    const [path] = c.covers.splice(i, 1);
    setFrame(c, "coverFrames", path, null);
  };
  const dropCover = (path) => cats().forEach((c) => {
    for (let i = (c.covers || []).length - 1; i >= 0; i--) {
      if (c.covers[i] === path) { removeCover(c, i); coversChanged = true; }
    }
  });
  const renderCovers = () => {
    $("#covers").innerHTML = cats().map((c) => {
      const picked = c.covers || [];
      const pool = byNewest(catalog.products).filter((p) => p.cat === c.slug).flatMap((p) => p.images.map((path) => [path, frameOf(p, path)]));
      return `
        <section class="cover-cat" data-cat="${c.slug}">
          <h2><img src="assets/img/logos/${c.slug}.png" alt="">${esc(c.name)}<button type="button" class="btn ghost" data-preview>Preview</button></h2>
          <div class="cover-picked">${picked.length ? picked.map((path, i) => `
            <div class="photo" data-i="${i}">
              <span class="photo-img" data-act="fit" title="Zoom / move">${photo(path, (c.coverFrames || {})[path])}</span>
              <div class="photo-tools">
                <button type="button" data-act="fit" title="Zoom / move in frame">⤢</button>
                <button type="button" data-act="left" title="Move left" ${i === 0 ? "disabled" : ""}>←</button>
                <button type="button" data-act="right" title="Move right" ${i === picked.length - 1 ? "disabled" : ""}>→</button>
                <button type="button" data-act="rotate" title="Rotate 90° right">⟳</button>
                <button type="button" data-act="del" class="del" title="Remove cover">✕</button>
              </div>
            </div>`).join("") : '<span class="none">None picked: the newest pieces are shown.</span>'}</div>
          <div class="cover-pool">${pool.map(([path, frame]) => {
            const n = picked.indexOf(path);
            return `<button type="button" data-path="${esc(path)}" class="${n >= 0 ? "on" : ""}" data-n="${n + 1}">${photo(path, frame, 'loading="lazy"')}</button>`;
          }).join("")}</div>
        </section>`;
    }).join("");
  };
  const changedCovers = () => { coversChanged = true; setDirty(true); renderCovers(); };
  $("#covers").addEventListener("click", async (e) => {
    const sec = e.target.closest(".cover-cat");
    if (!sec) return;
    const c = catBySlug(sec.dataset.cat);
    if (e.target.closest("[data-preview]")) return previewCovers(c);
    c.covers = c.covers || [];
    const pick = e.target.closest(".cover-pool button");
    const tool = e.target.closest("[data-act]");
    if (pick) {
      const path = pick.dataset.path;
      const at = c.covers.indexOf(path);
      if (at >= 0) removeCover(c, at);
      else if (c.covers.length >= 3) return toast("Up to 3 covers per category. Remove one first.", true);
      else {
        c.covers.push(path);
        // Start from how the product shows this photo (turned, zoomed); it can then be changed for the cover alone.
        const owner = catalog.products.find((p) => p.images.includes(path));
        const f = owner && frameOf(owner, path);
        if (f) setFrame(c, "coverFrames", path, [...f]);
      }
    } else if (tool) {
      const box = tool.closest(".photo"), i = Number(box.dataset.i);
      const act = tool.dataset.act, path = c.covers[i];
      if (act === "fit") {
        return openFramer(path, (c.coverFrames || {})[path], (f) => { setFrame(c, "coverFrames", path, f); changedCovers(); },
          (f) => {
            const x = JSON.parse(JSON.stringify(c));
            setFrame(x, "coverFrames", path, f);
            previewCovers(x);
          }, true);
      }
      if (act === "left") [c.covers[i - 1], c.covers[i]] = [c.covers[i], c.covers[i - 1]];
      if (act === "right") [c.covers[i + 1], c.covers[i]] = [c.covers[i], c.covers[i + 1]];
      if (act === "del") removeCover(c, i);
      if (act === "rotate") {
        box.classList.add("busy");
        try {
          setFrame(c, "coverFrames", path, await turnFrame(path, (c.coverFrames || {})[path]));
        } catch (err) {
          toast(err.message, true);
        }
      }
    } else return;
    coversChanged = true;
    setDirty(true);
    renderCovers();
  });

  // ---------- preview: the real store pages with the unpublished changes, in a phone or desktop window ----------
  // The store page reads window.corvoPreview from here (see frame.js). Nothing is saved or published.
  const pvFrame = $("#pvFrame"), pvStage = $("#pvStage");
  const PV_SIZE = { phone: [390, 760], desktop: [1280, 800] };
  let pv = null; // { product, photo, cat, view, size }
  const previewCatalog = (product, cover) => {
    const d = JSON.parse(JSON.stringify(catalog));
    if (product) {
      const at = d.products.findIndex((p) => p.id === product.id);
      at >= 0 ? (d.products[at] = product) : d.products.push(product);
    }
    if (cover) d.categories[d.categories.findIndex((c) => c.slug === cover.slug)] = cover;
    // Photos that aren't on the site yet are shown from memory.
    const keys = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [src(k), v]));
    d.products.forEach((p) => { p.images = p.images.map(src); if (p.frames) p.frames = keys(p.frames); });
    d.categories.forEach((c) => {
      if (c.covers) c.covers = c.covers.map(src);
      if (c.coverFrames) c.coverFrames = keys(c.coverFrames);
    });
    return d;
  };
  const sizePreview = () => {
    if (!pv) return;
    const [w, h] = PV_SIZE[pv.size];
    const k = Math.min(1, pvStage.clientWidth / w, pvStage.clientHeight / h);
    pvFrame.style.cssText = `width:${w}px;height:${h}px;transform:scale(${k});left:${(pvStage.clientWidth - w * k) / 2}px`;
  };
  const showPreview = () => {
    $("#preview").hidden = false;
    $("#pvViews").hidden = !pv.product;
    $("#pvViews").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === pv.view));
    $("#pvSizes").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.s === pv.size));
    sizePreview();
    const q = pv.product ? (pv.view === "page" ? `item=${pv.product.id}` : `c=${pv.product.cat}`) : `show=${pv.cat}`;
    pvFrame.src = `${pv.product ? "shop" : "categories"}.html?${q}&preview=${Date.now()}`;
  };
  const startSize = () => (window.innerWidth < 760 ? "phone" : "desktop");
  const previewProduct = (product, photo = 0) => {
    window.corvoPreview = previewCatalog(product);
    // A photo that isn't the main one only shows on the product page.
    pv = { product, photo, view: photo ? "page" : "card", size: startSize() };
    showPreview();
  };
  const previewCovers = (c) => {
    window.corvoPreview = previewCatalog(null, JSON.parse(JSON.stringify(c)));
    pv = { cat: c.slug, size: startSize() };
    showPreview();
  };
  const closePreview = () => {
    pv = null;
    $("#preview").hidden = true;
    pvFrame.src = "about:blank";
    delete window.corvoPreview;
  };
  pvFrame.addEventListener("load", () => {
    const doc = pvFrame.contentDocument;
    if (!pv || !doc || !doc.body || pvFrame.contentWindow.location.href === "about:blank") return;
    // Looking only: ordering and messaging are switched off in the preview.
    const st = doc.createElement("style");
    st.textContent = ".quick-buy, #mAdd, #mWa, .cart-btn { pointer-events: none !important; }";
    doc.head.append(st);
    if (!pv.product) return;
    if (pv.view === "card") {
      const card = doc.querySelector(`.card[data-id="${pv.product.id}"]`);
      if (card) card.scrollIntoView({ block: "center", behavior: "instant" });
    } else if (pv.photo) {
      const thumb = doc.querySelectorAll("#mThumbs button")[pv.photo];
      if (thumb) thumb.click();
    }
  });
  window.addEventListener("resize", sizePreview);
  $("#preview").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if ("pclose" in b.dataset) return closePreview();
    if (b.dataset.v) pv.view = b.dataset.v;
    if (b.dataset.s) pv.size = b.dataset.s;
    showPreview();
  });

  // ---------- publish: one commit with the catalogue, new photos and deletions ----------
  const publish = async () => {
    const btn = $("#publish");
    btn.disabled = true;
    try {
      setStatus("Publishing…");
      const ref = await api(`/git/ref/heads/${REPO.branch}`);
      const parent = ref.object.sha;
      const base = await api(`/git/commits/${parent}`);
      const tree = [];
      let k = 0;
      for (const [path, b64] of uploads) {
        setStatus(`Uploading photos ${++k}/${uploads.size}…`);
        const blob = await api("/git/blobs", { method: "POST", body: JSON.stringify({ content: b64, encoding: "base64" }) });
        tree.push({ path, mode: "100644", type: "blob", sha: blob.sha });
      }
      setStatus("Saving catalogue…");
      const cat = await api("/git/blobs", { method: "POST", body: JSON.stringify({ content: serialize(), encoding: "utf-8" }) });
      tree.push({ path: CATALOG, mode: "100644", type: "blob", sha: cat.sha });
      // Only delete photos that exist in the repo (sha: null removes a path from the tree).
      const existing = new Set((await api(`/git/trees/${base.tree.sha}?recursive=1`)).tree.map((t) => t.path));
      deletes.forEach((path) => existing.has(path) && tree.push({ path, mode: "100644", type: "blob", sha: null }));
      const newTree = await api("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
      const ids = [...changed];
      const message = `Admin: update ${ids.length ? ids.slice(0, 8).join(", ") + (ids.length > 8 ? ` +${ids.length - 8} more` : "") : ""}${coversChanged ? `${ids.length ? " and " : ""}category covers` : ""}`;
      const commit = await api("/git/commits", { method: "POST", body: JSON.stringify({ message, tree: newTree.sha, parents: [parent] }) });
      await api(`/git/refs/heads/${REPO.branch}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
      headSha = commit.sha;
      // Keep new photos as previews until GitHub Pages has rebuilt; the next reload reads them from the site.
      uploads.forEach((b64, path) => previews.set(path, b64));
      uploads.clear(); deletes.clear(); changed.clear(); coversChanged = false;
      setDirty(false);
      renderGrid();
      toast("Published! The store updates in 1–2 minutes.");
    } catch (err) {
      setDirty(true);
      toast(`Publish failed: ${err.message}`, true);
    }
  };
  $("#publish").addEventListener("click", publish);

  // ---------- tabs, filters, login ----------
  $("#tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $("#tabs").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    $("#pane-products").hidden = b.dataset.tab !== "products";
    $("#pane-covers").hidden = b.dataset.tab !== "covers";
  });
  $("#catChips").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    filter = b.dataset.c;
    renderChips(); renderGrid();
  });
  $("#search").addEventListener("input", renderGrid);
  $("#grid").addEventListener("click", (e) => {
    const t = e.target.closest(".tile");
    if (t) openEditor(productById(t.dataset.id));
  });
  window.addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

  const store = (remember) => {
    try {
      (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
      (remember ? sessionStorage : localStorage).removeItem(TOKEN_KEY);
    } catch (_) {}
  };
  const saved = () => { try { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; } };

  const connect = async () => {
    const repo = await api("");
    if (!repo.permissions || !repo.permissions.push) throw new Error("This token can read the repo but not write to it. Give it Contents: Read and write.");
    $("#login").hidden = true;
    $("#app").hidden = false;
    await load();
  };
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    token = $("#token").value.trim();
    const err = $("#loginErr");
    err.hidden = true;
    try {
      await connect();
      store($("#remember").checked);
      $("#token").value = "";
    } catch (ex) {
      err.textContent = /401|Bad credentials/.test(ex.message) ? "That token isn't valid. Check it and try again." : ex.message;
      err.hidden = false;
    }
  });
  $("#logout").addEventListener("click", () => {
    if (dirty && !confirm("You have unpublished changes. Log out anyway?")) return;
    try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch (_) {}
    dirty = false;
    location.reload();
  });

  token = saved();
  if (token) connect().catch(() => { token = ""; $("#login").hidden = false; });
  else $("#login").hidden = false;
})();
