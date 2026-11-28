// The Daily / Free switch every game page has, and the scope picker that only
// free play shows. The mode is in the address (?mode=free), so links and the
// browser's back button keep it.

const byId = (id) => document.getElementById(id);

// state.mode is set here; T must have `daily` and `free` labels.
export function initModes({ state, scope, layout, onChange }) {
  state.mode = new URLSearchParams(location.search).get("mode") === "free" ? "free" : "daily";
  const set = (mode) => {
    state.mode = mode;
    history.replaceState(null, "", mode === "free" ? "?mode=free" : location.pathname);
    layout.refresh();
    onChange();
  };
  byId("mode-daily").onclick = () => set("daily");
  byId("mode-free").onclick = () => set("free");
  return {
    set,
    render(T) {
      byId("mode-daily").textContent = T.daily;
      byId("mode-free").textContent = T.free;
      byId("mode-daily").disabled = state.mode === "daily";
      byId("mode-free").disabled = state.mode === "free";
      scope.show(state.mode === "free");
    },
  };
}
