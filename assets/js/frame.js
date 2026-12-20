// How a photo sits in its frame. Shared by the store and the admin panel, so both always look the same.
// The photo file itself is never changed: a frame is only a setting, [zoom, x %, y %, quarter turns, photo width / height].
// zoom 0 = the whole photo is visible, 1 = it fills the frame, above 1 = closer.
window.corvoFrame = (() => {
  // Photo shape as seen after turning it.
  const shape = (turns, aspect) => (turns % 2 ? 1 / aspect : aspect);

  // Sizes use container units, so the same setting works in a card, the product popup, the cart or the carousel.
  const css = ([z, x, y, turns = 0, aspect = 0.75]) => {
    const a = shape(turns, aspect);
    const fill = `max(100cqw, 100cqh * ${a})`, whole = `min(100cqw, 100cqh * ${a})`;
    const w = z >= 1 ? `${fill} * ${z}` : `(${whole} + (${fill} - ${whole}) * ${z})`;
    const h = `${w} / ${a}`;
    const own = turns % 2 ? [h, w] : [w, h];
    return `position:absolute;max-width:none;object-fit:cover;width:calc(${own[0]});height:calc(${own[1]});` +
      `left:calc((100cqw - ${w}) * ${x / 100} + ${w} / 2);top:calc((100cqh - ${h}) * ${y / 100} + ${h} / 2);` +
      `transform:translate(-50%,-50%) rotate(${turns * 90}deg);transition:none`;
  };

  // Photo without a frame: fill the box from the centre. Same look as object-fit: cover, but browsers shrink
  // an image they also have to crop poorly (grainy fabric), so it is placed like a framed one once its shape is known.
  const fit = (im) => { im.style.cssText = css([1, 50, 50, 0, im.naturalWidth / im.naturalHeight || 0.75]); };

  // Photo in its frame; attrs is extra HTML for the <img> tag.
  const html = (src, frame, attrs = "") =>
    `<span class="fr" style="display:block;position:relative;width:100%;height:100%;overflow:hidden;container-type:size">` +
    `<img src="${src}" ${frame ? `style="${css(frame)}"` : 'onload="corvoFrame.fit(this)"'} ${attrs}></span>`;

  return { shape, css, fit, html };
})();

// Inside the admin panel's preview window the store uses the admin's unpublished catalogue instead of the live one.
// Only a page of this same site can provide it; anywhere else the lookup fails and the live catalogue stays.
(() => {
  try {
    const draft = window.parent !== window && window.parent.corvoPreview;
    if (!draft) return;
    window.CORVO_CATALOG = JSON.parse(JSON.stringify(draft));
    window.CATEGORIES = window.CORVO_CATALOG.categories;
    window.PRODUCTS = window.CORVO_CATALOG.products;
  } catch (_) {}
})();
