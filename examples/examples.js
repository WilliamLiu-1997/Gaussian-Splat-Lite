import { examples } from "./catalog.js";

const list = document.querySelector("#example-list");
const search = document.querySelector("#example-search");
const empty = document.querySelector("#example-empty");
const stage = document.querySelector("#example-stage");
const toggle = document.querySelector("#sidebar-toggle");
const compact = window.matchMedia("(max-width: 640px)");
const sidebarKey = "gsl.examples.sidebarExpanded";
const legacyHashes = {
  "#portal": "bubble-portals",
  "#water-box": "water-simulation",
};
let preferredExpanded;

try {
  const stored = localStorage.getItem(sidebarKey);
  if (stored !== null) preferredExpanded = stored === "true";
} catch {
  // The gallery also works when browser storage is disabled.
}

function filterExamples() {
  const query = search.value.trim().toLowerCase();
  let matches = 0;
  for (const link of list.children) {
    link.hidden = !link.title.toLowerCase().includes(query);
    if (!link.hidden) matches++;
  }
  empty.hidden = matches > 0;
}

function setExpanded(expanded) {
  if (!expanded && search.value) {
    search.value = "";
    filterExamples();
  }
  document.body.classList.toggle("collapsed", !expanded);
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.title = expanded ? "Collapse sidebar" : "Expand sidebar";
  toggle.setAttribute("aria-label", toggle.title);
}

function restoreSidebar() {
  setExpanded(preferredExpanded ?? !compact.matches);
}

for (const { id, title, thumbnail } of examples) {
  const link = document.createElement("a");
  link.href = `#${id}`;
  link.draggable = false;
  link.title = title;
  link.setAttribute("aria-label", title);
  if (thumbnail) {
    const image = document.createElement("img");
    image.src = thumbnail;
    image.alt = "";
    image.draggable = false;
    link.append(image);
  }
  const label = document.createElement("span");
  label.textContent = title;
  link.append(label);
  list.append(link);
}

function showExample() {
  const requestedId = legacyHashes[location.hash] ?? location.hash.slice(1);
  const example = examples.find(({ id }) => id === requestedId) ?? examples[0];
  const hash = `#${example.id}`;
  if (location.hash !== hash) {
    history.replaceState(null, "", hash);
  }
  for (const link of list.children) {
    if (link.hash === hash) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }

  document.title = `${example.title} · Examples · Gaussian Splat Lite`;
  const frame = document.createElement("iframe");
  frame.title = example.title;
  frame.src = `./examples/${example.id}/`;
  stage.replaceChildren(frame);
}

search.addEventListener("input", filterExamples);
toggle.addEventListener("click", () => {
  preferredExpanded = toggle.getAttribute("aria-expanded") === "false";
  setExpanded(preferredExpanded);
  try {
    localStorage.setItem(sidebarKey, String(preferredExpanded));
  } catch {
    // Keep the choice in memory for this visit.
  }
});
list.addEventListener("click", (event) => {
  if (compact.matches && event.target.closest("a")) {
    setExpanded(false);
  }
});
compact.addEventListener("change", restoreSidebar);
window.addEventListener("hashchange", showExample);
restoreSidebar();
showExample();
