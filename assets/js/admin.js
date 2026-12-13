// CORVO admin panel. Reads the catalogue (assets/js/products.js) from GitHub, lets you edit products,
// photos and category covers in the browser, then publishes everything as one commit. GitHub Pages
// rebuilds the store from that commit within a minute or two.
(() => {
  const REPO = { owner: "usamamughal0033", name: "CORVO-OFFICIAL", branch: "main" };
  const CATALOG = "assets/js/products.js";
  const IMG_DIR = "assets/img/products";
  const TOKEN_KEY = "corvo-admin-token";
  const MAX_W = 1200, MAX_H = 1600, QUALITY = 0.82; // same size as the existing product photos
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
  const monthLabel = (k) => (k ? `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}` : "");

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
    .sort(([a, i], [b, j]) => (b.drop || "").localeCompare(a.drop || "") || (b.added || "").localeCompare(a.added || "") || i - j)
    .map(([p]) => p);
  // Photo framing set with the Fit tool: [zoom, x %, y %], applied the same way on the store.
  const frameCss = (f) => (f ? `object-position:${f[1]}% ${f[2]}%;transform-origin:${f[1]}% ${f[2]}%;transform:scale(${f[0]})` : "");
  const frameOf = (p, path) => (p.frames || {})[path];
  const nextId = (cat) => {
    const nums = catalog.products.filter((p) => p.id.startsWith(`${cat.prefix}-`)).map((p) => parseInt(p.id.split("-")[1], 10) || 0);
    return `${cat.prefix}-${String(Math.max(0, ...nums) + 1).padStart(3, "0")}`;
  };
  const stamp = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const newPath = (id) => `${IMG_DIR}/${id}-${stamp()}.jpg`;
  // Turned cover photos are saved as their own copy, so the product photo stays as it is.
  const COVER_DIR = "assets/img/covers";
  const coverPath = (slug) => `${COVER_DIR}/${slug}-${stamp()}.jpg`;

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

  // ---------- images: resize uploads, rotate ----------
  const loadImage = (url) => new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => fail(new Error("Couldn't read this image. Use a JPG or PNG (iPhone HEIC photos: export as JPG first)."));
    im.src = url;
  });
  const toJpeg = (im, turns = 0) => {
    const rot = turns % 2 === 1;
    let w = im.naturalWidth, h = im.naturalHeight;
    const fit = Math.min(1, (rot ? MAX_H : MAX_W) / w, (rot ? MAX_W : MAX_H) / h);
    w = Math.round(w * fit); h = Math.round(h * fit);
    const c = document.createElement("canvas");
    c.width = rot ? h : w; c.height = rot ? w : h;
    const g = c.getContext("2d");
    g.translate(c.width / 2, c.height / 2);
    g.rotate((turns * Math.PI) / 2);
    g.drawImage(im, -w / 2, -h / 2, w, h);
    return c.toDataURL("image/jpeg", QUALITY).split(",")[1];
  };
  const fileToJpeg = (file) => new Promise((ok, fail) => {
    const url = URL.createObjectURL(file);
    loadImage(url).then((im) => ok(toJpeg(im))).catch(fail).finally(() => URL.revokeObjectURL(url));
  });
  // Published photos are fetched fresh so the canvas can read them (same site, so no CORS issue).
  const rotatePath = async (path) => {
    const url = uploads.has(path) || previews.has(path) ? src(path) : `${path}?t=${Date.now()}`;
    return toJpeg(await loadImage(url), 1);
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
        <span class="tile-img">${p.images[0] ? `<img src="${esc(src(p.images[0]))}" style="${frameCss(frameOf(p, p.images[0]))}" alt="" loading="lazy">` : ""}
          ${p.sold ? '<span class="badge">Sold</span>' : p.drop === thisMonth() ? '<span class="badge new">New</span>' : ""}
          ${changed.has(p.id) ? '<span class="badge changed">Edited</span>' : ""}</span>
        <b>${esc(p.name)}</b>
        <small>${p.id} · Rs ${p.price ?? ""} · ${monthLabel(p.drop)}</small>
      </button>`).join("") : '<p class="empty">No products match.</p>';
  };

  // ---------- editor ----------
  let draft = null;     // working copy of the product being edited
  let isNew = false;

  const openEditor = (p, fresh = false) => {
    isNew = fresh;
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
    $("#edDrop").value = draft.drop || thisMonth();
    $("#edNote").value = draft.note || "";
    $("#edDelete").hidden = fresh;
    $("#edErr").hidden = true;
    renderFields();
    renderPhotos();
    $("#editor").hidden = false;
    document.body.style.overflow = "hidden";
    setTimeout(() => $("#edName").focus(), 50);
  };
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
        <span class="photo-img" data-act="fit" title="Zoom / move"><img src="${esc(src(path))}" style="${frameCss(frameOf(draft, path))}" alt=""></span>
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
      return openFramer(path, frameOf(draft, path), (f) => {
        draft.frames = draft.frames || {};
        f ? (draft.frames[path] = f) : delete draft.frames[path];
        renderPhotos();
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
        const old = imgs[i];
        const path = newPath(draft.id);
        uploads.set(path, await rotatePath(old));
        imgs[i] = path;
        if (draft.frames) delete draft.frames[old]; // framing doesn't carry over to the turned photo
        draft.removed = [...(draft.removed || []), old];
      } catch (err) {
        toast(err.message, true);
      }
    }
    renderPhotos();
  });

  // ---------- Fit tool: zoom and drag a photo inside the 3:4 frame ----------
  let fr = null; // { path, z, x, y }
  const frImg = $("#frImg"), frFrame = $("#frFrame");
  const drawFramer = () => {
    frImg.style.cssText = frameCss([fr.z, fr.x, fr.y]);
    $("#frZoom").value = fr.z;
    $("#frPct").textContent = `${Math.round(fr.z * 100)}%`;
  };
  // tall: the frame has the shape of a Categories carousel panel instead of a 3:4 product card.
  const openFramer = (path, frame, onSave, tall = false) => {
    const f = frame || [1, 50, 50];
    fr = { path, z: f[0], x: f[1], y: f[2], onSave };
    frFrame.classList.toggle("tall", tall);
    frImg.src = src(path);
    $("#framer").hidden = false;
    drawFramer();
  };
  const setZoom = (z) => { fr.z = Math.min(4, Math.max(1, Math.round(z * 100) / 100)); drawFramer(); };
  const closeFramer = (save) => {
    if (save && fr) {
      const r = (n) => Math.round(n * 10) / 10;
      fr.onSave(fr.z === 1 && r(fr.x) === 50 && r(fr.y) === 50 ? null : [fr.z, r(fr.x), r(fr.y)]);
    }
    fr = null;
    $("#framer").hidden = true;
  };
  $("#frZoom").addEventListener("input", (e) => setZoom(Number(e.target.value)));
  $("#frIn").addEventListener("click", () => setZoom(fr.z + 0.1));
  $("#frOut").addEventListener("click", () => setZoom(fr.z - 0.1));
  $("#frReset").addEventListener("click", () => { fr.z = 1; fr.x = 50; fr.y = 50; drawFramer(); });
  $("#frDone").addEventListener("click", () => closeFramer(true));
  $("#framer").addEventListener("click", (e) => { if (e.target.closest("[data-fclose]")) closeFramer(false); });
  frFrame.addEventListener("wheel", (e) => { e.preventDefault(); setZoom(fr.z - e.deltaY * 0.002); }, { passive: false });
  // Dragging moves the photo with the finger: how far the focus point shifts depends on how much of the
  // photo spills outside the frame (from its shape and the zoom).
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
      if (pinch) setZoom(fr.z * (d / pinch));
      pinch = d;
      return;
    }
    const W = frFrame.clientWidth, H = frFrame.clientHeight;
    const ratio = (frImg.naturalWidth / frImg.naturalHeight) / (W / H) || 1;
    const overX = Math.max(0, W * ratio - W), overY = Math.max(0, H / ratio - H);
    const spanX = overX * fr.z + (fr.z - 1) * W, spanY = overY * fr.z + (fr.z - 1) * H;
    if (spanX > 1) fr.x = Math.min(100, Math.max(0, fr.x - ((e.clientX - px) / spanX) * 100));
    if (spanY > 1) fr.y = Math.min(100, Math.max(0, fr.y - ((e.clientY - py) / spanY) * 100));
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

  $("#editForm").addEventListener("submit", (e) => {
    e.preventDefault();
    readFields();
    const err = $("#edErr");
    draft.name = $("#edName").value.trim();
    const priceVal = $("#edPrice").value.trim();
    draft.price = priceVal === "" ? null : Number(priceVal);
    draft.sold = $("#edSold").value === "yes";
    draft.drop = $("#edDrop").value || thisMonth();
    draft.note = $("#edNote").value.trim();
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

    if (isNew) catalog.products.push(draft);
    else catalog.products[catalog.products.findIndex((p) => p.id === draft.id)] = draft;
    changed.add(draft.id);
    isNew = false;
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
      sold: false, drop: thisMonth(), added: new Date().toISOString(), ig: "", images: [],
    }, true);
  });

  $("#editor").addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) closeEditor();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#framer").hidden) closeFramer(false);
    else if (!$("#editor").hidden) closeEditor();
  });

  // ---------- category covers ----------
  // Category cover extras: coverFrames = zoom per cover, coverFrom = turned copy -> original product photo.
  const tidyCovers = (c) => {
    ["coverFrames", "coverFrom"].forEach((k) => {
      if (!c[k]) return;
      Object.keys(c[k]).forEach((p) => (c.covers || []).includes(p) || delete c[k][p]);
      if (!Object.keys(c[k]).length) delete c[k];
    });
  };
  const removeCover = (c, i) => {
    const [path] = c.covers.splice(i, 1);
    if (path.startsWith(`${COVER_DIR}/`) && !cats().some((x) => (x.covers || []).includes(path))) discard(path);
    tidyCovers(c);
  };
  const dropCover = (path) => cats().forEach((c) => {
    for (let i = (c.covers || []).length - 1; i >= 0; i--) {
      const p = c.covers[i];
      if (p === path || (c.coverFrom || {})[p] === path) { removeCover(c, i); coversChanged = true; }
    }
  });
  const renderCovers = () => {
    $("#covers").innerHTML = cats().map((c) => {
      const picked = c.covers || [];
      const pool = byNewest(catalog.products).filter((p) => p.cat === c.slug).flatMap((p) => p.images);
      return `
        <section class="cover-cat" data-cat="${c.slug}">
          <h2><img src="assets/img/logos/${c.slug}.png" alt="">${esc(c.name)}</h2>
          <div class="cover-picked">${picked.length ? picked.map((path, i) => `
            <div class="photo" data-i="${i}">
              <span class="photo-img" data-act="fit" title="Zoom / move"><img src="${esc(src(path))}" style="${frameCss((c.coverFrames || {})[path])}" alt=""></span>
              <div class="photo-tools">
                <button type="button" data-act="fit" title="Zoom / move in frame">⤢</button>
                <button type="button" data-act="left" title="Move left" ${i === 0 ? "disabled" : ""}>←</button>
                <button type="button" data-act="right" title="Move right" ${i === picked.length - 1 ? "disabled" : ""}>→</button>
                <button type="button" data-act="rotate" title="Rotate 90° right">⟳</button>
                <button type="button" data-act="del" class="del" title="Remove cover">✕</button>
              </div>
            </div>`).join("") : '<span class="none">None picked: the newest pieces are shown.</span>'}</div>
          <div class="cover-pool">${pool.map((path) => {
            const n = picked.findIndex((x) => x === path || (c.coverFrom || {})[x] === path);
            return `<button type="button" data-path="${esc(path)}" class="${n >= 0 ? "on" : ""}" data-n="${n + 1}"><img src="${esc(src(path))}" alt="" loading="lazy"></button>`;
          }).join("")}</div>
        </section>`;
    }).join("");
  };
  const changedCovers = () => { coversChanged = true; setDirty(true); renderCovers(); };
  $("#covers").addEventListener("click", async (e) => {
    const sec = e.target.closest(".cover-cat");
    if (!sec) return;
    const c = catBySlug(sec.dataset.cat);
    c.covers = c.covers || [];
    const pick = e.target.closest(".cover-pool button");
    const tool = e.target.closest("[data-act]");
    if (pick) {
      const path = pick.dataset.path;
      const at = c.covers.findIndex((x) => x === path || (c.coverFrom || {})[x] === path);
      if (at >= 0) removeCover(c, at);
      else if (c.covers.length >= 3) return toast("Up to 3 covers per category. Remove one first.", true);
      else c.covers.push(path);
    } else if (tool) {
      const box = tool.closest(".photo"), i = Number(box.dataset.i);
      const act = tool.dataset.act, path = c.covers[i];
      if (act === "fit") {
        return openFramer(path, (c.coverFrames || {})[path], (f) => {
          c.coverFrames = c.coverFrames || {};
          f ? (c.coverFrames[path] = f) : delete c.coverFrames[path];
          tidyCovers(c);
          changedCovers();
        }, true);
      }
      if (act === "left") [c.covers[i - 1], c.covers[i]] = [c.covers[i], c.covers[i - 1]];
      if (act === "right") [c.covers[i + 1], c.covers[i]] = [c.covers[i], c.covers[i + 1]];
      if (act === "del") removeCover(c, i);
      if (act === "rotate") {
        box.classList.add("busy");
        try {
          const turned = coverPath(c.slug);
          uploads.set(turned, await rotatePath(path));
          const original = (c.coverFrom || {})[path] || path;
          c.covers[i] = turned;
          if (path.startsWith(`${COVER_DIR}/`)) discard(path); // an earlier turned copy is no longer needed
          c.coverFrom = { ...(c.coverFrom || {}), [turned]: original };
          tidyCovers(c);
        } catch (err) {
          toast(err.message, true);
        }
      }
    } else return;
    coversChanged = true;
    setDirty(true);
    renderCovers();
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
