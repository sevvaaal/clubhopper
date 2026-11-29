// The Daily / Free switch every game page has. Free play first shows the
// setup card (team / league / all football, scope.js); once started, a short
// line above the table says what was picked. The mode is in the address
// (?mode=free), so links and the browser's back button keep it.

const byId = (id) => document.getElementById(id);

// state.mode and state.ready (free play has been set up) are kept here;
// T must have `daily` and `free` labels.
export function initModes({ state, scope, layout, onChange }) {
  state.mode = new URLSearchParams(location.search).get("mode") === "free" ? "free" : "daily";
  state.ready = false;
  const set = (mode) => {
    state.mode = mode;
    history.replaceState(null, "", mode === "free" ? "?mode=free" : location.pathname);
    layout.refresh();
    onChange();
  };
  byId("mode-daily").onclick = () => set("daily");
  byId("mode-free").onclick = () => set("free");
  const api = {
    set,
    render(T) {
      byId("mode-daily").textContent = T.daily;
      byId("mode-free").textContent = T.free;
      byId("mode-daily").disabled = state.mode === "daily";
      byId("mode-free").disabled = state.mode === "free";
      scope.show(state.mode === "free" && state.ready);
    },
    // Free play that hasn't been set up yet shows the setup card instead of a puzzle.
    setupPending: () => state.mode === "free" && !state.ready,
    showSetup(T) {
      api.render(T);
      scope.setup(byId("app"), () => { state.ready = true; onChange(); });
    },
    // "Change" on the line above the game: back to the setup card.
    edit() { state.ready = false; onChange(); },
  };
  return api;
}
