// A small picture that opens large: anything with data-zoom="<image url>".
// A click anywhere, or Escape, closes it.

import { esc, getLang } from "./common.js";

const TEXT = { tr: { photo: "Fotoğraf", close: "Kapat" }, en: { photo: "Photo", close: "Close" } };
let box = null;

function open(src) {
  if (!box) {
    box = document.createElement("dialog");
    box.className = "photo-zoom";
    box.addEventListener("click", () => box.close());
    document.body.append(box);
  }
  const t = TEXT[getLang()];
  box.setAttribute("aria-label", t.photo);
  box.innerHTML = `<img src="${esc(src)}" alt=""><button type="button" aria-label="${t.close}">✕</button>`;
  box.showModal();
}

export const closePhoto = () => box?.close();

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-zoom]");
  if (b) open(b.dataset.zoom);
});
