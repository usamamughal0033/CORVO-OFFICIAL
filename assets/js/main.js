(() => {
  const C = window.CORVO;
  const CATS = window.CATEGORIES;
  const PRODUCTS = window.PRODUCTS;
  const page = document.body.dataset.page;
  const mobile = () => window.innerWidth < 760;
  const $ = (s, el = document) => el.querySelector(s);

  // ---------- helpers ----------
  const catBySlug = (slug) => CATS.find((c) => c.slug === slug);
  // Products without their own price use the store's default price for now.
  PRODUCTS.forEach((p) => { if (p.price == null) p.price = C.defaultPrice; });
  const price = (n) => `${C.currency} ${n.toLocaleString("en-US")}`;
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // size and condition live on the product itself; every other category field lives in product.details.
  const fieldValue = (p, key) => (key === "size" || key === "condition" ? p[key] : (p.details || {})[key]) || "";
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

  // New Arrivals: every piece has its own timer. It counts as new for 3 months from the moment it was
  // added in the admin panel (p.added), then leaves New Arrivals by itself and stays in the Full Collection.
  // Pieces without a date are the opening collection of October 2026. Keep in step with admin.js.
  const NEW_MONTHS = 3;
  const isNew = (p) => {
    if (!p.added) return false;
    const until = new Date(p.added);
    until.setMonth(until.getMonth() + NEW_MONTHS);
    return new Date() < until;
  };
  const freshCount = PRODUCTS.filter((p) => isNew(p) && !p.sold).length;
  const NEW_URL = "shop.html?v=new";
  // Newest added piece first, then catalogue order.
  const byNewest = (list) => list.map((p, i) => [p, i])
    .sort(([a, i], [b, j]) => (b.added || "").localeCompare(a.added || "") || i - j)
    .map(([p]) => p);

  // Placeholder photos until real product images are added.
  const placeholder = (kw, seed, w = 600, h = 800) =>
    `https://picsum.photos/seed/${kw.split(",")[0]}${seed}/${w}/${h}`;
  const fallback = (seed, w = 600, h = 800) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#111"/></svg>`)}`;

  const imagesFor = (p) => {
    if (p.images && p.images.length) return p.images;
    const kw = catBySlug(p.cat).kw;
    const s = hash(p.id) % 900;
    return [0, 1, 2].map((k) => placeholder(kw, s + k * 1000));
  };

  // Zoom, position and rotation set per photo in the admin panel (see frame.js).
  const FRAMES = {};
  PRODUCTS.forEach((p) => Object.assign(FRAMES, p.frames || {}));
  // frame: pass one to override the product photo's own framing (category covers), null for none.
  const img = (src, alt, seed, cls = "", frame = FRAMES[src]) =>
    window.corvoFrame.html(src, frame, `class="${cls}" alt="${alt}" loading="lazy" decoding="async"
      onerror="this.onerror=null;this.src='${fallback(seed)}'"`);

  // A link to one of the info tabs (#how, #size, #check ...) opens that tab.
  const openTab = () => {
    const d = location.hash && document.getElementById(location.hash.slice(1));
    if (d && d.tagName === "DETAILS") { d.open = true; d.scrollIntoView({ block: "center" }); }
  };
  addEventListener("hashchange", openTab);
  addEventListener("load", openTab);
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (a && a.getAttribute("href") === location.hash) setTimeout(openTab);
  });

  // ---------- search engines ----------
  // Each category and each piece gets its own title, description, address and Google product data.
  const SITE = "https://corvoofficial.com/";
  // The plain word for each category, the same as on links.html, so CAGE or LACE needs no guessing.
  const KIND = { cage: "Topwear", base: "Bottomwear", lace: "Footwear", essentials: "Accessories", ore: "Jewelry", relic: "Antiques" };
  const catName = (c) => (KIND[c.slug] ? `${c.name} · ${KIND[c.slug]}` : c.name);
  const CAT_SEO = {
    cage: ["Thrift Shirts, Tees & Polos in Pakistan", "Shop one-of-one thrift shirts, tees, polos and jackets. Pre-loved branded tops, picked by hand and delivered across Pakistan."],
    base: ["Thrift Jeans, Cargos & Jorts in Pakistan", "Shop one-of-one thrift jeans, cargo pants and jorts: baggy, distressed and washed denim, picked by hand. Delivery across Pakistan."],
    lace: ["Thrift Sneakers, Boots & Shoes in Pakistan", "Shop one-of-one pre-loved sneakers, boots and shoes, checked and photographed by us. Delivery across Pakistan."],
    essentials: ["Thrift Caps, Belts, Ties & Sunglasses", "Shop one-of-one caps, belts, ties and sunglasses to finish the fit. Pre-loved accessories, picked by hand. Delivery across Pakistan."],
    ore: ["Pendants, Chains & Rings in Pakistan", "Shop one-of-one pendants, chains, rings and bracelets. Statement jewelry, picked by hand. Delivery across Pakistan."],
    relic: ["Antiques & Decor: Plates, Clocks & More", "Shop one-of-one antiques and decor: collector plates, clocks, carvings and vinyl records. Delivery across Pakistan."],
  };
  const headTag = (sel, tag, attrs) => {
    let el = document.head.querySelector(sel);
    if (!el) { el = document.createElement(tag); Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v)); document.head.appendChild(el); }
    return el;
  };
  const seo = ({ title, desc, path, image, data }) => {
    const url = SITE + path;
    document.title = title;
    headTag('meta[name="description"]', "meta", { name: "description" }).content = desc;
    headTag('link[rel="canonical"]', "link", { rel: "canonical" }).href = url;
    [["og:title", title], ["og:description", desc], ["og:url", url], ["og:image", image || SITE + "assets/img/og.jpg"]]
      .forEach(([k, v]) => (headTag(`meta[property="${k}"]`, "meta", { property: k }).content = v));
    const old = document.getElementById("ldItem");
    if (old) old.remove();
    if (data) headTag("#ldItem", "script", { id: "ldItem", type: "application/ld+json" }).textContent = JSON.stringify(data);
  };
  const productData = (p, cat) => ({
    "@context": "https://schema.org", "@type": "Product", name: p.name, sku: p.id,
    image: imagesFor(p).filter((s) => !s.startsWith("http")).map((s) => SITE + s),
    description: `${p.name}. One-of-one thrift piece from ${cat.name}${p.condition ? `, condition: ${p.condition}` : ""}. Delivery across Pakistan.`,
    category: cat.name,
    offers: { "@type": "Offer", url: `${SITE}shop.html?item=${p.id}`, priceCurrency: "PKR", price: p.price,
      availability: p.sold ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
      itemCondition: "https://schema.org/UsedCondition", seller: { "@type": "Organization", name: "CORVO" } },
  });


  // Every ready-made message to CORVO ends with the terms link, so it is one tap away in the chat.
  const TERMS = "\n\nPlease read the order terms: https://corvoofficial.com/terms.html";
  const waLink = (msg) => `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(msg + TERMS)}`;

  const itemUrl = (p) => new URL(`shop.html?item=${p.id}`, location.href).href;
  const itemMessage = (p) =>
    `Hi CORVO! I'd like more photos, a video or details on this piece:\n\n${p.name} (${p.id})` +
    `\nPrice: ${price(p.price)}` + (p.size ? `\nSize: ${p.size}` : "") + `\n\n${itemUrl(p)}`;

  // Split text into letters that roll on hover.
  const split = (el) => {
    const text = el.textContent;
    el.setAttribute("aria-label", text);
    el.innerHTML = [...text]
      .map((ch, i) => {
        const c = ch === " " ? "&nbsp;" : ch;
        return `<span class="ch" style="--i:${i}" aria-hidden="true"><span>${c}</span><span>${c}</span></span>`;
      })
      .join("");
  };

  // ---------- shared chrome: nav, curtain, grain ----------
  const NAV = [
    { href: freshCount ? NEW_URL : "shop.html", label: freshCount ? "New Arrivals" : "Shop", sub: '<span id="clock">--:--</span>', key: "shop", align: "start" },
    { href: "categories.html", label: "Categories", key: "categories", align: "center" },
    { href: "index.html", logo: true, key: "home", align: "center" },
    { href: "about.html", label: "About", key: "about", align: "center" },
    { href: "contact.html", label: "Contact", sub: `<span>${new Date().getFullYear()}</span>`, key: "contact", align: "end" },
  ];

  // Crow badges in assets/img/logos: corvo.png for the main brand, <slug>.png for each category.
  const badge = (slug) => `assets/img/logos/${slug}.png`;

  const nav = document.createElement("nav");
  nav.className = "nav";
  nav.innerHTML = NAV.map((n) =>
    n.logo
      ? `<a href="${n.href}" class="nav-logo ${page === n.key ? "active" : ""}" aria-label="CORVO home"><span class="logo">CORVO</span></a>`
      : `<a href="${n.href}" class="nav-item ${n.align} ${page === n.key ? "active" : ""}">
          <span class="split">${n.label}</span>${n.sub ? `<small>${n.sub}</small>` : ""}</a>`
  ).join("");
  document.body.prepend(nav);

  const curtain = document.createElement("div");
  curtain.className = "curtain";
  const grain = document.createElement("div");
  grain.className = "grain";
  document.body.append(curtain, grain);

  document.querySelectorAll(".split").forEach(split);

  const tick = () => {
    const el = $("#clock");
    if (el) el.textContent = new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  };
  tick();
  setInterval(tick, 15000);

  // Page transitions: fade the curtain in, then leave.
  requestAnimationFrame(() => document.body.classList.add("ready"));
  window.addEventListener("pageshow", (e) => e.persisted && document.body.classList.remove("leaving"));
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target === "_blank") return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.href === location.href || a.hasAttribute("download")) return;
    if (url.pathname === location.pathname && url.hash) return;
    e.preventDefault();
    document.body.classList.add("leaving");
    setTimeout(() => (location.href = url.href), 420);
  });

  // ---------- LAYERS (what the Back button closes) ----------
  // A piece, the cart and the text pop-up open on top of the page. Each one is a step in the browser's
  // history, so Back (and the cross) closes only the top one and the visitor stays where they were.
  const layers = {}; // name -> { show(arg), hide() }
  let stack = []; // open layers, bottom to top: [name, arg]
  let goingBack = false; // stops a double tap on the cross from going back twice
  const topLayer = () => (stack.length ? stack[stack.length - 1][0] : "");
  // Opening the files directly (file://) makes Chrome reject URL updates; never let that break the page.
  const setState = (how, state, url) => { try { history[how](state, "", url || location.href); return true; } catch (_) { return false; } };
  const syncLayers = (next) => {
    const old = stack;
    let same = 0;
    while (same < old.length && same < next.length && String(old[same]) === String(next[same])) same++;
    stack = next;
    for (let i = old.length - 1; i >= same; i--) layers[old[i][0]].hide();
    for (let i = same; i < next.length; i++) layers[next[i][0]].show(next[i][1]);
    document.documentElement.classList.toggle("lock", next.length > 0);
  };
  const openLayer = (name, arg, url) => {
    const swap = topLayer() === name; // the same kind of layer changes its content instead of piling up
    const next = [...(swap ? stack.slice(0, -1) : stack), [name, arg]];
    setState(swap ? "replaceState" : "pushState", { stack: next, own: swap ? !!(history.state && history.state.own) : true }, url);
    syncLayers(next);
  };
  const closeLayer = (name) => {
    if (!stack.length || goingBack || (name && topLayer() !== name)) return;
    if (history.state && history.state.own) {
      goingBack = true;
      setTimeout(() => (goingBack = false), 700);
      history.back();
      return;
    }
    // Opened straight from a link: there is no step to go back to, so just close it.
    const u = new URL(location.href);
    if (topLayer() === "item") u.searchParams.delete("item");
    const next = stack.slice(0, -1);
    setState("replaceState", { stack: next }, u);
    syncLayers(next);
  };
  const savedLayers = (state) => ((state && state.stack) || []).filter(([name]) => layers[name]);
  let onHistory = null; // the shop puts its list back here first
  window.addEventListener("popstate", (e) => {
    goingBack = false;
    if (onHistory) onHistory(e.state);
    syncLayers(savedLayers(e.state));
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && topLayer() !== "info") closeLayer(); });

  // ---------- CART (every page) ----------
  // One-of-one pieces, so the cart is just a list of product ids kept in this browser.
  const CART_KEY = "corvo-cart";
  const cart = {
    ids: [],
    load() {
      let ids = [];
      try { ids = JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch (_) {}
      this.ids = ids.filter((id) => PRODUCTS.some((p) => p.id === id && !p.sold));
    },
    items() { return this.ids.map((id) => PRODUCTS.find((p) => p.id === id)); },
    total() { return this.items().reduce((t, p) => t + p.price, 0); },
    has(id) { return this.ids.includes(id); },
    save() {
      try { localStorage.setItem(CART_KEY, JSON.stringify(this.ids)); } catch (_) {}
      document.dispatchEvent(new CustomEvent("cart"));
    },
    add(id) { if (!this.has(id)) { this.ids.push(id); this.save(); } },
    remove(id) { this.ids = this.ids.filter((x) => x !== id); this.save(); },
    clear() { this.ids = []; this.save(); },
  };
  cart.load();
  // Coming back to a page the browser kept, or changing the cart in another tab: read it again,
  // so ordered or removed pieces don't reappear.
  const reloadCart = () => { cart.load(); document.dispatchEvent(new CustomEvent("cart")); };
  window.addEventListener("pageshow", (e) => e.persisted && reloadCart());
  window.addEventListener("storage", (e) => { if (e.key === CART_KEY || e.key === null) reloadCart(); });

  const cartBtn = document.createElement("button");
  cartBtn.className = "cart-btn";
  cartBtn.innerHTML = '<span class="split">Cart</span> <b id="cartCount">(0)</b>';
  split(cartBtn.querySelector(".split"));

  const drawer = document.createElement("aside");
  drawer.className = "drawer";
  drawer.hidden = true;
  drawer.setAttribute("aria-label", "Cart");
  drawer.innerHTML = `
    <div class="drawer-bg" data-cart-close></div>
    <div class="drawer-box">
      <header class="drawer-head"><h2>Cart <span id="drawerCount"></span></h2>
        <button data-cart-close><span class="split">Close ✕</span></button></header>
      <div class="drawer-list" id="drawerList"></div>
      <footer class="drawer-foot">
        <p class="drawer-total"><span>Subtotal</span><b id="drawerTotal"></b></p>
        <p class="m-how">No payment on the website. After you order, we confirm on WhatsApp and share the payment details. Free delivery in Lahore, and across Pakistan from ${price(C.delivery.freeFrom)}. No cash on delivery. <a href="terms.html">Order terms</a></p>
        <a class="btn solid" href="checkout.html" id="drawerCheckout"><span>Checkout</span><span>→</span></a>
        <button class="btn" data-cart-close><span>Continue shopping</span><span>←</span></button>
      </footer>
    </div>`;
  drawer.querySelectorAll(".split").forEach(split);
  if (page !== "checkout") document.body.append(cartBtn);
  document.body.append(drawer);

  const cartLine = (p) => `
        <div class="line">
          <a class="line-img" href="shop.html?item=${p.id}">${img(imagesFor(p)[0], p.name, hash(p.id))}</a>
          <div class="line-info">
            <a class="line-name" href="shop.html?item=${p.id}">${p.name}</a>
            <span class="line-meta">${p.id}${p.size ? ` · ${p.size}` : ""}</span>
            <button class="line-remove" type="button" data-remove="${p.id}">Remove</button>
          </div>
          <b class="line-price">${price(p.price)}</b>
        </div>`;
  const renderCart = () => {
    const items = cart.items();
    cartBtn.querySelector("b").textContent = `(${items.length})`;
    $("#drawerCount").textContent = `(${items.length})`;
    $("#drawerTotal").textContent = price(cart.total());
    $("#drawerCheckout").classList.toggle("disabled", !items.length);
    $("#drawerList").innerHTML = items.length ? items.map(cartLine).join("") : '<p class="drawer-empty">Your cart is empty.</p>';
  };
  let drawerTimer;
  layers.cart = {
    show() {
      clearTimeout(drawerTimer);
      drawer.hidden = false;
      requestAnimationFrame(() => drawer.classList.toggle("open", stack.some(([name]) => name === "cart")));
    },
    hide() {
      drawer.classList.remove("open");
      drawerTimer = setTimeout(() => (drawer.hidden = true), 400);
    },
  };
  const openCart = () => openLayer("cart");
  const bump = () => { cartBtn.classList.remove("bump"); void cartBtn.offsetWidth; cartBtn.classList.add("bump"); };
  cartBtn.addEventListener("click", openCart);
  drawer.addEventListener("click", (e) => {
    if (e.target.closest("[data-cart-close]")) closeLayer("cart");
    const rm = e.target.closest("[data-remove]");
    if (rm) cart.remove(rm.dataset.remove);
    if (e.target.closest("#drawerCheckout.disabled")) e.preventDefault();
    // The piece that is already open under the cart: just close the cart.
    const a = e.target.closest(".line a");
    if (a && stack.some(([name, id]) => name === "item" && a.href.endsWith(`item=${id}`))) { e.preventDefault(); closeLayer("cart"); }
  });
  document.addEventListener("cart", renderCart);
  renderCart();

  // ---------- INFO POP-UP ----------
  // Size guide, checks and order terms open over the page, so nobody loses their place. The words
  // come from about.html and terms.html, so they are written only once.
  const INFO = {
    "about.html#size": ["Size guide", "#size > :not(summary)"],
    "about.html#check": ["How we check every piece", "#check > :not(summary)"],
    "terms.html": ["Order terms", "main > h2, main > table, main > p:not(.lead):not(.foot)"],
  };
  const info = document.createElement("dialog");
  info.className = "info-pop";
  info.setAttribute("aria-labelledby", "infoTitle");
  info.innerHTML = `
    <div class="info-pop-in">
      <header><h2 id="infoTitle"></h2><button type="button" aria-label="Close" data-info-close>✕</button></header>
      <div class="info-pop-body" tabindex="-1"></div>
    </div>`;
  document.body.append(info);
  layers.info = {
    async show(key) {
      const [title, pick] = INFO[key];
      try {
        const res = await fetch(key.split("#")[0]);
        if (!res.ok) throw new Error(res.status);
        const parts = new DOMParser().parseFromString(await res.text(), "text/html").querySelectorAll(pick);
        if (!parts.length) throw new Error("no text");
        if (topLayer() !== "info" || stack[stack.length - 1][1] !== key) return; // closed while loading
        const body = info.querySelector(".info-pop-body");
        info.querySelector("h2").textContent = title;
        body.replaceChildren(...parts);
        if (!info.open) info.showModal();
        body.scrollTop = 0;
      } catch (_) {
        location.replace(key); // the full page still works if the pop-up can't
      }
    },
    hide() { if (info.open) info.close(); },
  };
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    const key = a && a.getAttribute("href");
    if (!key || !Object.hasOwn(INFO, key) || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    openLayer("info", key);
  }, true); // before the page-fade handler above, which skips prevented clicks
  // The dark area around the text, the cross, Escape and a phone's Back all close it.
  info.addEventListener("click", (e) => { if (e.target === info || e.target.closest("[data-info-close]")) closeLayer("info"); });
  info.addEventListener("cancel", (e) => { e.preventDefault(); closeLayer("info"); });
  info.addEventListener("close", () => { if (!info.open) closeLayer("info"); });
  // Escape closes only the pop-up, not the piece or cart under it.
  info.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); });

  // ---------- HOME ----------
  if (page === "home") {
    // Categories, the logo and About sit on the string between the two sneakers.
    // Points along the string, measured on a 1600 × 899 copy of the artwork (the file itself is a larger upscale).
    const STRING = [[300, 390], [350, 409], [400, 425], [450, 439], [500, 450], [550, 459], [600, 467],
      [650, 473], [700, 477], [750, 479], [800, 480], [850, 479], [900, 476], [950, 472], [1000, 466],
      [1050, 458], [1100, 448], [1150, 435], [1200, 421], [1250, 404], [1300, 385]];
    const stringY = (x) => {
      let i = STRING.findIndex(([px]) => px >= x);
      if (i <= 0) i = i === 0 ? 1 : STRING.length - 1;
      const [[x0, y0], [x1, y1]] = [STRING[i - 1], STRING[i]];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    };
    // "Shop all" takes the middle of the string; the corvo logo moves to the top centre.
    const shopLink = document.createElement("a");
    shopLink.href = "shop.html";
    shopLink.className = "nav-item center";
    shopLink.innerHTML = '<span class="split">Shop all</span>';
    split(shopLink.querySelector(".split"));
    const [, categoriesLink, logoLink, aboutLink] = nav.children;
    logoLink.after(shopLink);
    const riders = [categoriesLink, shopLink, aboutLink];
    riders.forEach((el) => el.classList.add("on-string"));
    const artImg = $("#pageArt img");
    // Where the two characters are (same 1600 × 899 scale); this band is scaled to span nearly the full width.
    const CHARS = { x: 80, y: 332, w: 1408, h: 466 };

    // New Arrivals teaser: under the artwork on phones, bottom-left corner on bigger screens.
    const teaser = document.createElement("a");
    teaser.className = "home-new";
    teaser.href = freshCount ? NEW_URL : "shop.html";
    teaser.innerHTML = freshCount
      ? `<small>New Arrivals</small><strong>${freshCount} new ${freshCount === 1 ? "piece" : "pieces"}</strong><span class="split">Shop new arrivals</span>`
      : `<small>One of one</small><strong>The Full Collection</strong><span class="split">Shop the collection</span>`;
    document.body.append(teaser);
    teaser.querySelectorAll(".split").forEach(split);

    const placeOnString = () => {
      const iw = 1600, ih = 899;
      // Phones: the characters fill the full width and sit a little higher, leaving room for the teaser below.
      const s = Math.min((innerWidth * (mobile() ? 1 : 0.9)) / CHARS.w, (innerHeight - 160) / CHARS.h);
      const ox = innerWidth / 2 - (CHARS.x + CHARS.w / 2) * s;
      const oy = innerHeight * (mobile() ? 0.46 : 0.55) - (CHARS.y + CHARS.h / 2) * s; // from the top of the page
      Object.assign(artImg.style, { width: `${iw * s}px`, height: `${ih * s}px`, left: `${ox}px`, top: `${oy}px` });
      teaser.style.top = mobile() ? `${oy + (CHARS.y + CHARS.h) * s + 48}px` : "";
      const r = nav.getBoundingClientRect();
      const box = { left: r.left, top: r.top + scrollY };
      // New Arrivals and Contact sit in the top corners; the nav itself stays centred for the words on the string.
      nav.style.setProperty("--corner-top", `${(mobile() ? 18 : 36) - box.top}px`);
      [0.3, 0.5, 0.7].forEach((fx, i) => {
        const sx = innerWidth * fx;
        const ix = (sx - ox) / s;
        const slope = (stringY(ix + 4) - stringY(ix - 4)) / 8;
        riders[i].style.left = `${sx - box.left}px`;
        riders[i].style.top = `${oy + stringY(ix) * s - box.top}px`;
        riders[i].style.setProperty("--tilt", `${(Math.atan(slope) * 180) / Math.PI}deg`);
      });
    };
    if (artImg.complete) placeOnString();
    artImg.addEventListener("load", placeOnString);
    window.addEventListener("resize", placeOnString);

  }

  // ---------- CATEGORIES: curved 3D carousel ----------
  if (page === "categories") {
    const stage = $("#stage");
    const ring = $("#ring");
    const label = $("#ringLabel");
    const N = 18;
    const step = 360 / N;
    let W, H, R, P, T;
    const panels = [];

    for (let i = 0; i < N; i++) {
      const cat = CATS[i % CATS.length];
      const count = PRODUCTS.filter((p) => p.cat === cat.slug && !p.sold).length;
      const seed = 300 + i * 7;
      const a = document.createElement("a");
      a.className = "panel";
      a.href = `shop.html?c=${cat.slug}`;
      // Covers picked in the admin panel; otherwise the main photo of each piece in the category.
      const picked = cat.covers && cat.covers.length;
      const shots = picked
        ? cat.covers
        : byNewest(PRODUCTS).filter((p) => p.cat === cat.slug && p.images.length).map((p) => p.images[0]);
      const cover = shots.length ? shots[Math.floor(i / CATS.length) % shots.length] : placeholder(cat.kw, seed, 500, 900);
      a.innerHTML = `${img(cover, cat.name, seed, "", picked ? (cat.coverFrames || {})[cover] || null : undefined)}
        <span class="cap"><span>${cat.name}${KIND[cat.slug] ? ` <small>${KIND[cat.slug]}</small>` : ""}</span><span>${String(count).padStart(2, "0")} pcs</span></span>`;
      ring.appendChild(a);
      panels.push({ el: a, cat, i });
    }

    const layout = () => {
      const m = mobile();
      W = m ? 170 : 260;
      H = m ? 300 : 470;
      const gap = m ? 14 : 22;
      R = (N * (W + gap)) / (2 * Math.PI);
      P = m ? 620 : 900;
      T = R - (m ? 190 : 290);
      stage.style.perspective = `${P}px`;
      panels.forEach(({ el, i }) => {
        el.style.width = `${W}px`;
        el.style.height = `${H}px`;
        el.style.margin = `${-H / 2}px 0 0 ${-W / 2}px`;
        el.style.transform = `rotateY(${i * step}deg) translateZ(${-R}px)`;
      });
    };
    layout();
    window.addEventListener("resize", layout);

    let rot = -140, vel = 0, dragging = false, lastX = 0, moved = 0, idle = 0, lastFront = null;

    const norm = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
    const frame = () => {
      if (!dragging) {
        rot += vel;
        vel *= 0.94;
        if (Math.abs(vel) < 0.02 && ++idle > 90) rot += 0.04;
      }
      ring.style.transform = `translateZ(${T}px) rotateY(${rot}deg)`;
      let front = null, best = 999;
      panels.forEach((p) => {
        const a = norm(p.i * step + rot);
        // Panels near the sides grow large in perspective; fade them out instead of letting them crowd the edges.
        const fade = Math.min(1, Math.max(0, (78 - Math.abs(a)) / 16));
        p.el.style.visibility = fade > 0 ? "visible" : "hidden";
        p.el.style.opacity = fade.toFixed(3);
        if (Math.abs(a) < best) (best = Math.abs(a)), (front = p);
      });
      if (front && front.cat !== lastFront) {
        lastFront = front.cat;
        const idx = CATS.indexOf(front.cat) + 1;
        label.innerHTML = `<span>${String(idx).padStart(2, "0")} / ${String(CATS.length).padStart(2, "0")}</span>
          <img class="badge" src="${badge(front.cat.slug)}" alt=""><strong>${front.cat.name}</strong><span>${KIND[front.cat.slug] ? `${KIND[front.cat.slug]} · ` : ""}${front.cat.tag}</span>`;
      }
      requestAnimationFrame(frame);
    };
    // categories.html?show=base starts on that category (used by the admin preview); otherwise an intro spin.
    const start = panels.find((p) => p.cat.slug === new URLSearchParams(location.search).get("show"));
    if (start) rot = -start.i * step;
    else vel = 7;
    requestAnimationFrame(frame);

    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      vel -= (e.deltaY + e.deltaX) * 0.012; // scroll down spins the carousel the same way as dragging left
      idle = 0;
    }, { passive: false });
    stage.addEventListener("pointerdown", (e) => {
      dragging = true; moved = 0; lastX = e.clientX; idle = 0;
      stage.classList.add("grabbing");
    });
    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      moved += Math.abs(dx);
      // Finger / mouse right turns the front panel right.
      const d = -dx * (mobile() ? 0.25 : 0.12);
      rot += d;
      vel = d;
    });
    window.addEventListener("pointerup", () => {
      dragging = false;
      stage.classList.remove("grabbing");
    });
    // A drag shouldn't count as a click on a panel.
    stage.addEventListener("click", (e) => { if (moved > 6) { e.preventDefault(); e.stopPropagation(); } }, true);
  }

  // ---------- SHOP: grid wall + product modal ----------
  if (page === "shop") {
    const params = new URLSearchParams(location.search);
    let active = catBySlug(params.get("c")) ? params.get("c") : "all";
    let view = params.get("v") === "new" ? "new" : "all"; // New Arrivals or Full Collection

    // Two sections, and one category menu that filters whichever section is open.
    const VIEWS = [{ key: "new", name: "New Arrivals" }, { key: "all", name: "Full Collection" }];
    const inView = (v) => (v === "new" ? PRODUCTS.filter(isNew) : PRODUCTS);
    const forSale = (list) => list.filter((p) => !p.sold).length;
    const views = $("#views");
    views.innerHTML = VIEWS.map((v) => `<button type="button" data-v="${v.key}"><span class="split">${v.name}</span> <small>${forSale(inView(v.key))}</small></button>`).join("");
    views.querySelectorAll(".split").forEach(split);
    const catMenu = $("#catMenu");

    // Types inside a category, found from the piece's name (or its Type field). The first match wins,
    // so new uploads land in the right tab by themselves; anything else goes under More.
    const SUBS = {
      essentials: [["caps", "Caps", /\b(cap|hat|beanie)s?\b/i], ["belts", "Belts", /\bbelts?\b/i], ["ties", "Ties", /ties?\b/i],
        ["socks", "Socks", /\bsocks?\b/i], ["sunglasses", "Sunglasses", /glasses\b/i], ["more", "More", /./]],
    };
    const subOf = (p) => SUBS[p.cat].find(([, , re]) => re.test(`${(p.details && p.details.type) || ""} ${p.name}`))[0];
    let sub = SUBS[active] && SUBS[active].some(([key]) => key === params.get("t")) ? params.get("t") : "all";
    const subsRow = $("#subs");

    const wall = $("#wall");
    // Title and description of the list that is open (category, New Arrivals or the whole shop).
    const listSeo = () => {
      const cat = catBySlug(active);
      const q = new URLSearchParams();
      if (view === "new") q.set("v", "new");
      if (cat) q.set("c", cat.slug);
      const path = "shop.html" + (q.toString() ? "?" + q : "");
      if (cat) seo({ title: `${CAT_SEO[cat.slug] ? CAT_SEO[cat.slug][0] : cat.name} | CORVO`, desc: CAT_SEO[cat.slug] ? CAT_SEO[cat.slug][1] : cat.tag, path });
      else if (view === "new") seo({ title: "New Arrivals: Fresh Thrift Finds | CORVO", desc: "The newest one-of-one pieces at CORVO: thrift clothing, sneakers, accessories and jewelry added in the last three months. Delivery across Pakistan.", path });
      else seo({ title: "Shop Thrift Clothing, Shoes & Jewelry | CORVO", desc: "Shop the full CORVO collection: pre-loved shirts, jeans, sneakers, accessories, jewelry and antiques. One of each, no restocks. Delivery across Pakistan.", path });
    };
    const render = () => {
      const all = inView(view);
      const inCat = active === "all" ? all : all.filter((p) => p.cat === active);
      const list = sub === "all" ? inCat : inCat.filter((p) => subOf(p) === sub);
      const cat = catBySlug(active);
      const tabs = SUBS[active] ? SUBS[active].map(([key, name]) => [key, name, inCat.filter((p) => subOf(p) === key)]).filter(([, , l]) => l.length) : [];
      subsRow.hidden = !tabs.length;
      subsRow.innerHTML = tabs.length ? [["all", "All", inCat], ...tabs]
        .map(([key, name, l]) => `<button type="button" data-t="${key}" class="${key === sub ? "on" : ""}" aria-pressed="${key === sub}">${name} <small>${forSale(l)}</small></button>`).join("") : "";
      $("#shopBadge").src = badge(cat ? cat.slug : "corvo");
      $("#shopTitle").innerHTML = cat ? `${cat.name}${KIND[cat.slug] ? ` <small>${KIND[cat.slug]}</small>` : ""}` : "Shop";
      listSeo();
      $("#shopCount").textContent = `${String(forSale(list)).padStart(2, "0")} available`;
      views.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("on", b.dataset.v === view);
        b.setAttribute("aria-pressed", b.dataset.v === view);
      });
      catMenu.innerHTML = [{ slug: "all", name: "All categories" }, ...CATS]
        .map((c) => `<option value="${c.slug}">${catName(c)} (${forSale(c.slug === "all" ? all : all.filter((p) => p.cat === c.slug))})</option>`).join("");
      catMenu.value = active;
      wall.innerHTML = list.length ? byNewest(list).map(card).join("") : `
          <div class="wall-note">
            <h2>${cat ? `No new arrivals in ${catName(cat)} right now` : "New pieces are on the way"}</h2>
            <p>We add one-of-one pieces as we find them. Follow <a href="${C.instagram}" target="_blank" rel="noopener">${C.instagramHandle}</a> to see them first.</p>
            <button type="button" class="btn solid" data-all><span>Shop the full collection</span><span>→</span></button>
          </div>`;
      requestAnimationFrame(() => wall.classList.add("in"));
    };
    const card = (p, i) => `
          <div class="card ${p.sold ? "sold" : ""}" data-id="${p.id}" role="button" tabindex="0" style="--d:${(i % 12) * 45}ms">
            <span class="card-img">${img(imagesFor(p)[0], p.name, hash(p.id))}${p.sold ? '<em class="tag">Sold</em>' : isNew(p) ? '<em class="tag">New</em>' : ""}</span>
            <span class="card-cap"><span class="card-name">${esc(p.name)}</span>${p.price != null && !p.sold ? `<span class="card-price">${price(p.price)}</span>` : ""}</span>
            <span class="card-meta"><span>${p.id}</span><span>${esc(p.size)}</span></span>
            ${p.sold ? "" : `<button class="quick-buy ${cart.has(p.id) ? "in" : ""}" data-add="${p.id}">${cart.has(p.id) ? "In cart ✓" : "Add to cart"}</button>`}
          </div>`;

    // Every section, category and type is a step too, so Back returns to the list before it.
    const show = () => {
      const u = new URL(location.href);
      u.searchParams.delete("item");
      active === "all" ? u.searchParams.delete("c") : u.searchParams.set("c", active);
      view === "all" ? u.searchParams.delete("v") : u.searchParams.set("v", view);
      sub === "all" ? u.searchParams.delete("t") : u.searchParams.set("t", sub);
      if (u.href === location.href) return;
      setState("replaceState", { ...history.state, y: scrollY });
      setState("pushState", { stack: [] }, u);
      wall.classList.remove("in");
      setTimeout(render, 250);
    };
    onHistory = (state) => {
      const q = new URLSearchParams(location.search);
      const c = catBySlug(q.get("c")) ? q.get("c") : "all";
      const v = q.get("v") === "new" ? "new" : "all";
      const t = SUBS[c] && SUBS[c].some(([key]) => key === q.get("t")) ? q.get("t") : "all";
      if (c === active && v === view && t === sub) return;
      [active, view, sub] = [c, v, t];
      render();
      if (state && state.y != null) requestAnimationFrame(() => scrollTo(0, state.y));
    };
    views.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      view = b.dataset.v;
      sub = "all";
      show();
    });
    catMenu.addEventListener("change", () => { active = catMenu.value; sub = "all"; show(); });
    subsRow.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      sub = b.dataset.t;
      subsRow.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      show();
    });
    wall.addEventListener("click", (e) => { if (e.target.closest("[data-all]")) { view = "all"; sub = "all"; show(); } });
    render();

    // The middle nav glides into whichever gap between rows is nearest the centre of the screen,
    // so it never sits on top of a photo.
    const navEl = $(".nav");
    let navY = innerHeight / 2;
    const followGap = () => {
      const rows = [];
      wall.querySelectorAll(".card, .wall-note").forEach((c) => {
        const r = c.getBoundingClientRect();
        const row = rows.find((x) => Math.abs(x.top - r.top) < 8);
        if (row) row.bottom = Math.max(row.bottom, r.bottom);
        else rows.push({ top: r.top, bottom: r.bottom });
      });
      if (rows.length) {
        rows.sort((a, b) => a.top - b.top);
        const gaps = [((subsRow.hidden ? $(".shop-top") : subsRow).getBoundingClientRect().bottom + rows[0].top) / 2];
        for (let i = 0; i < rows.length - 1; i++) gaps.push((rows[i].bottom + rows[i + 1].top) / 2);
        gaps.push(rows[rows.length - 1].bottom + 40);
        const mid = innerHeight / 2;
        const onScreen = gaps.filter((g) => g > 50 && g < innerHeight - 50);
        const target = (onScreen.length ? onScreen : [mid]).reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
        navY += (target - navY) * 0.22;
        navEl.style.top = `${navY.toFixed(1)}px`;
      }
      requestAnimationFrame(followGap);
    };
    followGap();

    // Modal
    const modal = $("#modal");
    let modalTimer;
    const open = (id) => {
      const u = new URL(location.href);
      u.searchParams.set("item", id);
      openLayer("item", id, u);
    };
    const showItem = (id) => {
      const p = PRODUCTS.find((x) => x.id === id);
      if (!p) return;
      clearTimeout(modalTimer);
      const imgs = imagesFor(p);
      const cat = catBySlug(p.cat);
      const seed = hash(p.id);
      $("#mMain").innerHTML = img(imgs[0], p.name, seed);
      $("#mThumbs").innerHTML = imgs
        .map((s, i) => `<button class="${i === 0 ? "on" : ""}" data-src="${s}">${img(s, "", seed + i + 1)}</button>`)
        .join("");
      $("#mCat").textContent = `${catName(cat)} — ${p.id}`;
      $("#mName").textContent = p.name;
      $("#mPrice").textContent = p.sold ? "Sold out" : price(p.price);
      // Detail rows come from the category's fields (Waist for bottoms, Metal for jewelry, …); empty ones are left out.
      const specs = (cat.fields || []).map((f) => [f.label, fieldValue(p, f.key)]).filter(([, v]) => v);
      specs.push(["Stock", p.sold ? "Sold" : "One of one"]);
      $("#mSpecs").innerHTML = specs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
      $("#mNote").textContent = p.note || "";
      const wa = $("#mWa");
      wa.href = waLink(itemMessage(p));
      modal.classList.toggle("is-sold", !!p.sold);
      modal.dataset.id = p.id;
      $("#mAdd").hidden = !!p.sold;
      syncAdd();
      wa.querySelector(".split").textContent = p.sold ? "Ask for similar on WhatsApp" : "Ask on WhatsApp";
      split(wa.querySelector(".split"));
      modal.hidden = false;
      modal.querySelector(".modal-box").scrollTop = 0;
      requestAnimationFrame(() => modal.classList.toggle("open", stack.some(([name]) => name === "item")));
      const first = imagesFor(p)[0];
      seo({ title: `${p.name} | CORVO`, path: `shop.html?item=${p.id}`, image: first.startsWith("http") ? "" : SITE + first, data: productData(p, cat),
        desc: `${p.name}: one-of-one thrift piece from ${cat.name}. ${p.sold ? "Sold. Ask us for similar pieces." : "Order online at CORVO."} Delivery across Pakistan.` });
    };
    // Modal "Add to cart": adds the piece, then becomes "View cart".
    const syncAdd = () => {
      const inCart = cart.has(modal.dataset.id);
      const label = $("#mAdd .split");
      label.textContent = inCart ? "In cart — view cart" : "Add to cart";
      split(label);
      $("#mAdd span:last-child").textContent = inCart ? "→" : "+";
    };
    $("#mAdd").addEventListener("click", () => {
      if (cart.has(modal.dataset.id)) { openCart(); return; } // opens over the piece; Back returns to it
      cart.add(modal.dataset.id);
      bump();
    });
    // Keep card buttons and the modal in step with the cart (also when items are removed in the drawer).
    document.addEventListener("cart", () => {
      wall.querySelectorAll("[data-add]").forEach((b) => {
        const inCart = cart.has(b.dataset.add);
        b.classList.toggle("in", inCart);
        b.textContent = inCart ? "In cart ✓" : "Add to cart";
      });
      if (modal.dataset.id) syncAdd();
    });
    layers.item = {
      show: showItem,
      hide() {
        modal.classList.remove("open");
        modalTimer = setTimeout(() => (modal.hidden = true), 400);
        listSeo();
      },
    };

    wall.addEventListener("click", (e) => {
      const add = e.target.closest("[data-add]");
      if (add) { // first tap adds the piece, a second tap opens the cart
        if (cart.has(add.dataset.add)) openCart();
        else { cart.add(add.dataset.add); bump(); }
        return;
      }
      const card = e.target.closest(".card");
      if (card) open(card.dataset.id);
    });
    wall.addEventListener("keydown", (e) => {
      const card = e.target.closest(".card");
      if (card && e.target === card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(card.dataset.id); }
    });
    $("#mThumbs").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      $("#mThumbs").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      $("#mMain").innerHTML = img(b.dataset.src, esc($("#mName").textContent), 0);
    });
    modal.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeLayer("item"); });

    // Shareable item links: shop.html?item=SH-001
    const deep = PRODUCTS.find((p) => p.id === params.get("item"));
    if (deep && !savedLayers(history.state).length) {
      const u = new URL(location.href);
      if (active === "all") { active = deep.cat; u.searchParams.set("c", active); render(); }
      setState("replaceState", { stack: [["item", deep.id]] }, u);
      setTimeout(() => { if (!stack.length) syncLayers([["item", deep.id]]); }, 300);
    }
  }

  // ---------- ABOUT ----------
  if (page === "about") {
    // Light on the glass follows the cursor.
    document.querySelectorAll(".glass").forEach((g) =>
      g.addEventListener("pointermove", (e) => {
        const r = g.getBoundingClientRect();
        g.style.setProperty("--mx", `${e.clientX - r.left}px`);
        g.style.setProperty("--my", `${e.clientY - r.top}px`);
      })
    );
  }

  // ---------- CHECKOUT ----------
  if (page === "checkout") {
    const form = $("#coForm");
    // Delivery charge for a city: 0 is free, null means it depends on a city that is not typed yet.
    const fee = (city) => {
      if (cart.total() >= C.delivery.freeFrom || /lah?or|\blhr\b|لاہور/i.test(city)) return 0;
      return city ? C.delivery.charge : null;
    };
    const showSummary = () => {
      const items = cart.items();
      const f = fee(form.city.value.trim());
      $("#coGrid").hidden = !items.length;
      $("#coEmpty").hidden = !!items.length || !$("#coDone").hidden;
      $("#coItems").innerHTML = items.map(cartLine).join("");
      $("#coSubtotal").textContent = price(cart.total());
      $("#coDelivery").textContent = f === null ? `Free in ${C.delivery.freeCity}, ${price(C.delivery.charge)} elsewhere` : f ? price(f) : "Free";
      $("#coTotal").textContent = price(cart.total() + (f || 0));
      $("#coPlaceTotal").textContent = price(cart.total() + (f || 0));
    };
    $("#coItems").addEventListener("click", (e) => {
      const rm = e.target.closest("[data-remove]");
      if (rm) cart.remove(rm.dataset.remove);
    });
    document.addEventListener("cart", showSummary);
    form.city.addEventListener("input", showSummary);
    form.city.addEventListener("change", showSummary);
    // Email parts of the page show only while order emails are on (orderEmail in config.js).
    document.querySelectorAll("[data-order-email]").forEach((el) => (el.hidden = !C.orderEmail));
    // The thank-you page is kept with this step, so coming back from WhatsApp shows it again.
    const showDone = ({ no, email, wa, mailed }) => {
      $("#coGrid").hidden = true;
      $("#coEmpty").hidden = true;
      $("#coDone").hidden = false;
      $("#coDoneText").textContent = `WhatsApp opens with order ${no} already written. Tap Send there, so it reaches us. Didn't open? Tap the button below.`;
      $("#coStepEmail").textContent = `Copy sent to ${email}`;
      $("#coStepEmail").hidden = !mailed; // shown only once the email really went out
      $("#coDoneWa").href = wa;
    };
    if (history.state && history.state.done && !cart.items().length) showDone(history.state.done);
    showSummary();
    window.addEventListener("pageshow", showSummary); // the browser may fill the city in again after Back
    $("#coWa").href = waLink("Hi CORVO! I have a question before I order.");

    const itemLine = (p) => `${p.name} (${p.id})${p.size ? ` — ${p.size}` : ""} — ${price(p.price)}`;
    const itemList = (items) => items.map((p) => `• ${itemLine(p)}`).join("\n");
    // The customer's WhatsApp message: each piece is its name and link, then the totals and where to send it.
    const orderText = (d, items, total) =>
      `${items.map((p) => `${p.name}\n${itemUrl(p)}`).join("\n\n")}\n\n${total}\n\n` +
      `Name: ${d.name}\nWhatsApp: ${d.phone}\n${C.orderEmail ? `Email: ${d.email}\n` : ""}City: ${d.city}\nAddress: ${d.address}` +
      (d.note ? `\nNote: ${d.note}` : "");
    // 03XX XXXXXXX → 923XXXXXXXXX for wa.me links.
    const waNumber = (phone) => {
      const n = phone.replace(/\D/g, "");
      if (n.startsWith("0")) return `92${n.slice(1)}`;
      if (n.length === 10 && n.startsWith("3")) return `92${n}`;
      return n;
    };
    // Step 1 of the WhatsApp process: CORVO asks the customer to confirm. The order email gives the
    // store a one-tap link that opens this message in a chat with the customer.
    const confirmRequest = (no, d, items, total) =>
      `Assalam o Alaikum ${d.name}!\n\nThank you for shopping with *CORVO*. We've received your order *${no}*:\n\n` +
      `${itemList(items)}\n\n${total}\n*Delivery to:* ${d.address}, ${d.city}\n\n` +
      `Payment is in advance, no cash on delivery. We ship with PostEx and send you the tracking number.\nOrder terms: https://corvoofficial.com/terms.html\n\nPlease reply *YES* to confirm your order and we'll share the payment details with you.\n\n— Team CORVO`;
    // Sends one email through FormSubmit to the store (see orderEmail in config.js); `_cc` copies the customer in.
    // Its _autoresponse field does not work for forms sent from a script, so the customer's email is a copy.
    // keepalive lets it finish while the phone switches to WhatsApp.
    // A dropped connection or a refusal is tried again, up to 4 times in all.
    const sendCopy = async (fields, waits = [2000, 6000, 15000]) => {
      try {
        const res = await fetch(`https://formsubmit.co/ajax/${C.orderEmail}`, {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(fields),
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || String(out.success) !== "true") throw new Error(out.message || res.status);
      } catch (e) {
        if (!waits.length) throw e;
        await new Promise((r) => setTimeout(r, waits[0]));
        return sendCopy(fields, waits.slice(1));
      }
    };

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const err = $("#coError");
      err.hidden = true;
      form.querySelectorAll(".bad").forEach((el) => el.classList.remove("bad"));
      const d = Object.fromEntries(new FormData(form));
      Object.keys(d).forEach((k) => (d[k] = String(d[k]).trim()));
      // Required fields, a full-length phone number and, when order emails are on, a valid email.
      const bad = ["name", "phone", ...(C.orderEmail ? ["email"] : []), "city", "address"].filter((k) => !d[k]);
      if (d.phone && d.phone.replace(/\D/g, "").length < 10 && !bad.includes("phone")) bad.push("phone");
      if (C.orderEmail && d.email && !form.email.checkValidity()) bad.push("email");
      if (bad.length) {
        bad.forEach((k) => form[k].classList.add("bad"));
        err.textContent = "Please fill in the highlighted fields.";
        err.hidden = false;
        form[bad[0]].focus();
        return;
      }
      const items = cart.items();
      if (!items.length) return showSummary();
      const no = `CRV-${Date.now().toString(36).toUpperCase().slice(-6)}`;
      const f = fee(d.city) || 0;
      const total = price(cart.total() + f);
      const totals = `Subtotal: ${price(cart.total())}\nDelivery: ${f ? price(f) : "Free"}\nTotal: ${total}`;
      const text = orderText(d, items, totals);
      // WhatsApp is the order itself, so it opens right away with the tap (phones block it later).
      // The email is a copy: it goes out behind it and can never stop an order.
      const wa = waLink(`Hi CORVO! I placed order ${no} on the website and I'd like to confirm it.\n\n${text}`);
      const tab = window.open(wa, "_blank");
      if (tab) tab.opener = null;
      const done = { no, email: d.email, wa, mailed: false };
      setState("replaceState", { ...history.state, done });
      cart.clear();
      showDone(done);
      scrollTo(0, 0);
      if (!tab) location.href = wa; // no new tab allowed: use this one, Back shows the thank-you page
      if (!C.orderEmail) return; // orders are on WhatsApp only
      const common = { _template: "table", _captcha: "false", Order: no };
      const details = {
        Delivery: f ? price(f) : "Free",
        Total: total,
        Name: d.name,
        WhatsApp: d.phone,
        email: d.email,
        City: d.city,
        Address: d.address,
        Note: d.note || "—",
      };
      // 1. The store's email, with the one-tap link that asks the customer to confirm.
      sendCopy({
        ...common,
        _subject: `New CORVO order ${no} — ${total}`,
        _replyto: d.email,
        "Step 1 — ask customer to confirm (tap to open WhatsApp)": `https://wa.me/${waNumber(d.phone)}?text=${encodeURIComponent(confirmRequest(no, d, items, totals))}`,
        Items: items.map(itemLine).join(" | "),
        ...details,
      }).catch((e) => console.warn("Store order email not sent:", e.message));
      // 2. The customer's confirmation.
      sendCopy({
        ...common,
        _subject: `Your CORVO order ${no}`,
        _cc: d.email,
        _replyto: C.orderEmail,
        Items: items.map((p) => `${p.name}${p.size ? ` (${p.size})` : ""} ${price(p.price)} ${itemUrl(p)}`).join(" | "),
        ...details,
        "What happens next": `Send your order on WhatsApp (${C.whatsappDisplay}) if you haven't yet. We share the payment details there, then ship with PostEx and send you the tracking number.`,
        "Order terms": "https://corvoofficial.com/terms.html",
      }).then(() => {
        done.mailed = true;
        setState("replaceState", { ...history.state, done });
        showDone(done);
      }).catch((e) => console.warn("Customer order email not sent:", e.message));
    });
  }

  // ---------- FOOTER (Home and About) ----------
  if ($("#footCats")) {
    document.querySelectorAll(".wa-number").forEach((el) => (el.textContent = `WhatsApp: ${C.whatsappDisplay}`));
    document.querySelectorAll(".ig-handle").forEach((el) => (el.textContent = C.instagramHandle));
    document.querySelectorAll(".mail-text").forEach((el) => (el.textContent = C.email));
    document.querySelectorAll("[data-ig]").forEach((a) => (a.href = C.instagram));
    document.querySelectorAll(".year").forEach((el) => (el.textContent = new Date().getFullYear()));
    $("#footCats").innerHTML = CATS.map((c) => `<a href="shop.html?c=${c.slug}"><img class="badge" src="${badge(c.slug)}" alt=""><span>${c.name}${KIND[c.slug] ? ` <small>${KIND[c.slug]}</small>` : ""}</span></a>`).join("");
    document.querySelectorAll('.foot-cols a[href^="#"]').forEach((a) =>
      a.addEventListener("click", () => {
        const d = document.querySelector(a.getAttribute("href"));
        if (d && d.tagName === "DETAILS") d.open = true;
      })
    );
  }

  // ---------- CONTACT ----------
  if (page === "contact") {
    const links = {
      wa: waLink("Hi CORVO!"),
      mail: `mailto:${C.email}`,
      ig: C.instagram,
    };
    document.querySelectorAll("[data-link]").forEach((a) => (a.href = links[a.dataset.link]));
    $("#waText").textContent = C.whatsappDisplay;
    $("#mailText").textContent = C.email;
    $("#igText").textContent = C.instagramHandle;
  }

  // After a refresh, or Back from another page, open again what was open.
  const reopen = savedLayers(history.state);
  if (reopen.length && !stack.length) syncLayers(reopen);

  // Footer contacts wherever present.
  document.querySelectorAll("[data-wa]").forEach((a) => (a.href = waLink("Hi CORVO!")));
  document.querySelectorAll("[data-mail]").forEach((a) => (a.href = `mailto:${C.email}`));
})();
