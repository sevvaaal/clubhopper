// The chat next to a duel. On wide screens it stands beside the table; on
// phones and narrow windows it is a button in the corner that opens a panel.
// It lives outside #app, so a new round never wipes out what you are typing.

import { esc } from "./common.js";

const TEXT = {
  tr: { title: "Sohbet", hint: "Rakibine bir şey yaz.", placeholder: "Mesaj yaz…", send: "Gönder", close: "Kapat", unread: (n) => `${n} yeni mesaj` },
  en: { title: "Chat", hint: "Say something to your opponent.", placeholder: "Type a message…", send: "Send", close: "Close", unread: (n) => `${n} new message${n === 1 ? "" : "s"}` },
};
const PEEK = 5000; // how long a new message shows over the closed button
const beside = matchMedia("(width >= 1000px)"); // as in style.css

export function initChat(box, { send }) {
  box.innerHTML = `
    <p class="chat-peek" hidden></p>
    <button type="button" class="chat-toggle" aria-expanded="false" aria-controls="chat-panel"><span data-title></span> <b data-unread hidden></b></button>
    <section class="chat-panel" id="chat-panel">
      <header><h2 data-title></h2><button type="button" class="chat-close">✕</button></header>
      <ol class="chat-log" role="log"></ol>
      <form><input maxlength="200" autocomplete="off" enterkeyhint="send"><button></button></form>
    </section>`;
  const $ = (s) => box.querySelector(s);
  const [peek, toggle, log, form, input] = [".chat-peek", ".chat-toggle", ".chat-log", "form", "input"].map($);
  let lines = [], you = 0, names = [], lang = "tr", open = false, unread = 0, peekTimer = null;
  let drawn = "";

  const seen = () => open || beside.matches;
  const drawUnread = () => {
    if (seen()) unread = 0;
    $("[data-unread]").hidden = !unread;
    $("[data-unread]").textContent = unread;
    toggle.setAttribute("aria-label", unread ? `${TEXT[lang].title}, ${TEXT[lang].unread(unread)}` : TEXT[lang].title);
    if (seen()) peek.hidden = true;
  };
  const drawLog = () => {
    log.innerHTML = lines.length
      ? lines.map((m, i) => `<li class="${m.by === you ? "is-you" : "is-rival"}">${m.by !== lines[i - 1]?.by ? `<small>${esc(names[m.by] ?? "")}</small>` : ""}<span>${esc(m.text)}</span></li>`).join("")
      : `<li class="chat-empty">${TEXT[lang].hint}</li>`;
    log.scrollTop = log.scrollHeight;
  };
  const setOpen = (value) => {
    open = value;
    box.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", open);
    drawUnread();
    // on a phone the keyboard would cover what your opponent said
    if (open) { log.scrollTop = log.scrollHeight; if (matchMedia("(pointer: fine)").matches) input.focus(); }
    else if (!beside.matches) toggle.focus();
  };

  toggle.onclick = () => setOpen(true);
  $(".chat-close").onclick = () => setOpen(false);
  box.addEventListener("keydown", (e) => { if (e.key === "Escape" && open) setOpen(false); });
  beside.addEventListener("change", () => { drawUnread(); drawLog(); });
  form.onsubmit = (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    send(text);
    input.value = "";
  };

  return {
    // Called on every change of the room; `room` is null when there is nobody to talk to.
    show(room, nextLang) {
      box.hidden = !room;
      document.body.classList.toggle("has-chat", !!room);
      if (!room) { lines = []; unread = 0; drawn = ""; open = false; box.classList.remove("is-open"); input.value = ""; peek.hidden = true; return; }
      lang = nextLang;
      you = room.you;
      names = room.players.map((p) => p?.name);
      const gone = room.players[1 - you].left;
      input.disabled = form.querySelector("button").disabled = gone;
      const key = JSON.stringify([lang, you, names]);
      if (key === drawn) return;
      drawn = key;
      const t = TEXT[lang];
      box.querySelectorAll("[data-title]").forEach((x) => { x.textContent = t.title; });
      $(".chat-close").setAttribute("aria-label", t.close);
      input.placeholder = t.placeholder;
      input.setAttribute("aria-label", t.placeholder);
      form.querySelector("button").textContent = t.send;
      drawUnread();
      drawLog();
    },
    // From the server: everything said so far, or one new line.
    receive(m) {
      if (m.log) lines = m.log;
      else {
        lines.push(m.add);
        if (m.add.by !== you && !seen()) {
          unread++;
          peek.textContent = m.add.text;
          peek.hidden = false;
          clearTimeout(peekTimer);
          peekTimer = setTimeout(() => { peek.hidden = true; }, PEEK);
        }
      }
      drawUnread();
      drawLog();
    },
    typing: () => document.activeElement === input,
    focus: () => input.focus(),
  };
}
