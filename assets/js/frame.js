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

  // <img> for a photo; attrs is extra HTML for the tag. Without a frame it is a plain image.
  const html = (src, frame, attrs = "") => (frame
    ? `<span class="fr" style="display:block;position:relative;width:100%;height:100%;overflow:hidden;container-type:size"><img src="${src}" style="${css(frame)}" ${attrs}></span>`
    : `<img src="${src}" ${attrs}>`);

  return { shape, css, html };
})();
