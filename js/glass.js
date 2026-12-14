// Both the original brew selector and added stock rows keep the native select
// as the source of truth. Clone only the original control, never the brew data.
let active = null;

export function mountPicker(select) {
  const field = select.closest(".field");
  const label = field.querySelector("label");
  const wrap = document.getElementById("glass-linked-roast").cloneNode(false);
  const trigger = document.getElementById("glass-select-trigger").cloneNode(true);
  const menu = document.getElementById("glass-select-menu").cloneNode(false);
  wrap.id = select.id + "-glass";
  wrap.className = "glass-select";
  trigger.id = label.htmlFor;
  const value = trigger.querySelector(".glass-select-label");
  value.id = select.id + "-value";
  value.textContent = "";
  menu.id = select.id + "-menu";
  menu.hidden = true;
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", menu.id);
  trigger.setAttribute("aria-labelledby", label.id + " " + value.id);
  menu.setAttribute("aria-labelledby", label.id);
  wrap.append(trigger, menu);
  select.after(wrap);
}

export function closeGlassSelect(focus=false) {
  if (!active) return;
  const wrap = active;
  active = null;
  wrap.classList.remove("open", "opens-up");
  wrap.closest(".card")?.classList.remove("dropdown-open");
  wrap.querySelector(".glass-select-menu").hidden = true;
  const trigger = wrap.querySelector(".glass-select-trigger");
  trigger.setAttribute("aria-expanded", "false");
  if (focus) trigger.focus({preventScroll:true});
}

export function syncPicker(select) {
  const wrap = select.nextElementSibling;
  const current = select.selectedOptions[0];
  wrap.querySelector(".glass-select-label").textContent = current?.textContent || "请选择";
  for (const item of wrap.querySelectorAll("[data-glass-option]")) {
    const chosen = item.dataset.value === select.value;
    item.classList.toggle("selected",chosen);
    item.setAttribute("aria-selected",String(chosen));
  }
}

export function setPickerOptions(select, items, requested=select.value) {
  const wrap = select.nextElementSibling;
  const menu = wrap.querySelector(".glass-select-menu");
  const hadFocus = menu.contains(document.activeElement);
  const native = document.createDocumentFragment();
  const custom = document.createDocumentFragment();
  for (const {value, title, subtitle, label, disabled} of items) {
    const option = new Option(label || title, value);
    option.disabled = !!disabled;
    native.append(option);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "glass-select-option";
    button.setAttribute("role","option");
    button.dataset.glassOption = "1";
    button.dataset.value = value;
    button.disabled = !!disabled;
    for (const [cls, text] of [["glass-opt-title",title],["glass-opt-sub tabular",subtitle]]) {
      if (!text) continue;
      const span = document.createElement("span");
      span.className = cls;
      span.textContent = text;
      button.append(span);
    }
    custom.append(button);
  }
  select.replaceChildren(native);
  select.value = items.some(item=>String(item.value)===String(requested)) ? requested : items[0].value;
  menu.replaceChildren(custom);
  syncPicker(select);
  if (hadFocus) wrap.querySelector(".glass-select-trigger").focus({preventScroll:true});
}

function positionMenu() {
  if (!active) return;
  const rect = active.getBoundingClientRect();
  const main = active.closest(".app-main").getBoundingClientRect();
  const bottom = Math.min(window.innerHeight, main.bottom, document.querySelector(".tab-bar").getBoundingClientRect().top);
  const above = rect.top - Math.max(main.top,0) - 12;
  const below = bottom - rect.bottom - 12;
  const up = below < 240 && above > below;
  active.classList.toggle("opens-up",up);
  active.querySelector(".glass-select-menu").style.maxHeight = Math.max(64,Math.min(240,up?above:below))+"px";
}

function openPicker(wrap) {
  closeGlassSelect();
  active = wrap;
  wrap.classList.add("open");
  wrap.closest(".card").classList.add("dropdown-open");
  wrap.querySelector(".glass-select-trigger").setAttribute("aria-expanded","true");
  const menu = wrap.querySelector(".glass-select-menu");
  menu.hidden = false;
  positionMenu();
  const chosen = menu.querySelector(".selected");
  menu.scrollTop = chosen ? chosen.offsetTop - 6 : 0;
}

export function bindGlassPickers() {
  document.addEventListener("change", e=>{
    if (e.target.matches("select.sr-only-select")) syncPicker(e.target);
  });
  document.addEventListener("click", e=>{
    const wrap = e.target.closest(".glass-select");
    if (e.target.closest(".glass-select-trigger")) {
      if (wrap===active) closeGlassSelect();
      else openPicker(wrap);
      return;
    }
    const item = e.target.closest("[data-glass-option]");
    if (item && wrap) {
      const select = wrap.previousElementSibling;
      select.value = item.dataset.value;
      closeGlassSelect(true);
      select.dispatchEvent(new Event("change",{bubbles:true}));
      return;
    }
    if (active && wrap!==active && !e.target.closest("label")?.control?.closest(".glass-select")) closeGlassSelect();
  });
  document.addEventListener("focusin", e=>{
    if (active && !active.contains(e.target)) closeGlassSelect();
  });
  document.addEventListener("keydown", e=>{
    const wrap = e.target.closest(".glass-select");
    if (e.key==="Escape" && active) {
      e.preventDefault();
      closeGlassSelect(true);
      return;
    }
    if (!wrap || !["ArrowDown","ArrowUp","End","Home"].includes(e.key)) return;
    e.preventDefault();
    if (wrap!==active) openPicker(wrap);
    const items = [...wrap.querySelectorAll("[data-glass-option]:enabled")];
    if (!items.length) return;
    const index = items.indexOf(e.target);
    const selected = items.findIndex(item=>item.classList.contains("selected"));
    let next = index<0 ? Math.max(0,selected) : index+(e.key==="ArrowUp"?-1:1);
    if (e.key==="Home") next=0;
    if (e.key==="End") next=items.length-1;
    items[Math.max(0,Math.min(next,items.length-1))].focus();
  });
  window.addEventListener("resize",positionMenu);
  document.querySelector(".app-main").addEventListener("scroll",positionMenu,{passive:true});
  window.addEventListener("scroll",positionMenu,{passive:true});
}
