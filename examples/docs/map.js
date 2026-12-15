import { drawLinks } from "./mapLinks.js";
import "./map.css";

const map = document.querySelector("#component-map");
const canvas = map.querySelector(".map-canvas");
const select = map.querySelector("select");
const search = map.querySelector("header input");
const count = map.querySelector("header [role=status]");
const nodes = new Map(
  [...canvas.querySelectorAll(".map-node")].map((node) => [
    node.hash.slice(1),
    node,
  ]),
);
const paths = [...canvas.querySelectorAll("[data-link]")];
const panels = [...map.querySelectorAll("[data-component]")];

new ResizeObserver(() => drawLinks(canvas, nodes, paths)).observe(canvas);

function updateMap() {
  const hash = location.hash.slice(1);
  const id = nodes.has(hash) ? hash : select.options[0].value;
  const active = nodes.get(id);
  select.value = id;
  const related = new Map();
  for (const panel of panels) {
    panel.hidden = panel.dataset.component !== id;
    if (!panel.hidden) {
      for (const link of panel.querySelectorAll(".map-related a"))
        related.set(
          link.hash.slice(1),
          link.querySelector("small").textContent,
        );
    }
  }

  for (const path of paths) {
    const connected = path.dataset.link.split(" ").includes(id);
    path.classList.toggle("active", connected);
    if (connected) path.parentNode.append(path);
  }

  for (const [key, node] of nodes) {
    node.classList.toggle("connected", related.has(key));
    const caption = node.querySelector("small");
    caption.textContent = related.get(key) || caption.dataset.group;
    if (node === active) node.setAttribute("aria-current", "true");
    else node.removeAttribute("aria-current");
  }
}

select.addEventListener("change", () => {
  location.hash = select.value;
});
window.addEventListener("hashchange", updateMap);
updateMap();

const terms = panels.map((panel) => {
  const node = nodes.get(panel.dataset.component);
  const fields = [...panel.querySelectorAll("td:first-child")].map((cell) =>
    cell.textContent.toLowerCase(),
  );
  const name =
    `${panel.dataset.component} ${node.getAttribute("aria-label")}`.toLowerCase();
  return { node, name, fields };
});

search.addEventListener("input", () => {
  const query = search.value.trim().toLowerCase();
  let matches = 0;
  for (const { node, name, fields } of terms) {
    const match =
      name.includes(query) || fields.some((field) => field.includes(query));
    if (match) matches++;
    node.classList.toggle("dimmed", !match);
    node.classList.toggle("match", !!query && match);
  }
  count.textContent = query
    ? `${matches} of ${nodes.size}`
    : `${nodes.size} components`;
});

search.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  const query = search.value.trim().toLowerCase();
  if (!query) return;
  const match =
    terms.find(({ name }) => name.includes(query)) ??
    terms.find(({ fields }) => fields.includes(query)) ??
    terms.find(({ node }) => node.classList.contains("match"));
  match?.node.click();
});

for (const panel of panels) {
  const filter = panel.querySelector("input");
  if (!filter) continue;

  panel.querySelector(".map-tools button").addEventListener("click", () => {
    map.querySelector("[aria-current]").focus({ preventScroll: true });
    map.closest("main").scrollTop = 0;
  });

  function filterRows() {
    const query = filter.value.trim().toLowerCase();
    let total = 0;
    let matches = 0;
    for (const group of panel.querySelectorAll(".map-group")) {
      const before = matches;
      const matchTitle = group
        .querySelector("h3 a")
        .textContent.toLowerCase()
        .includes(query);
      for (const table of group.querySelectorAll("table")) {
        const start = matches;
        for (const row of table.tBodies[0].rows) {
          row.hidden =
            !matchTitle && !row.textContent.toLowerCase().includes(query);
          total++;
          if (!row.hidden) matches++;
        }
        table.hidden = matches === start;
      }
      group.hidden = matches === before;
      group.querySelector("small").textContent = matches - before;
    }
    panel.querySelector("[role=status]").textContent = query
      ? `${matches} of ${total} entries`
      : `${total} entries`;
  }
  filter.addEventListener("input", filterRows);
  filterRows();
}
