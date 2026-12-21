import { componentTree } from "./components.js";

function card({ id, name, label, group }) {
  const text = label.replace(/([a-z0-9])([A-Z])/g, "$1<wbr>$2");
  return `<a class="map-node" href="#${id}" aria-label="${name}">
    <span>${text}<small data-group="${group}"></small></span>
  </a>`;
}

function branch(node) {
  return `<div class="map-branch">${card(node)}${node.children.map(branch).join("")}</div>`;
}

function arrow(id, color) {
  return `<marker id="${id}" orient="auto-start-reverse" markerWidth="5" markerHeight="6" refX="3" refY="3" markerUnits="userSpaceOnUse">
    <path d="M0 0L5 3L0 6Z" fill="var(${color})"/>
  </marker>`;
}

function connector([a, b]) {
  if (b.children.includes(a)) [a, b] = [b, a];
  const cross = a.children.includes(b) ? "" : ' class="cross"';
  const start = b.links.get(a.id) ? ' marker-start="url(#map-arrow)"' : "";
  const end = a.links.get(b.id) ? ' marker-end="url(#map-arrow)"' : "";
  return `<path data-link="${a.id} ${b.id}"${cross}${start}${end}/>`;
}

function diagram([root, ...others], edges) {
  const size = (node) =>
    1 + node.children.reduce((sum, child) => sum + size(child), 0);
  const rows = (list) => Math.max(0, ...list.map(size));
  const sorted = root.children.sort((a, b) => size(a) - size(b));
  const middle = Math.floor(sorted.length / 2);
  const top = sorted.slice(0, middle);
  const bottom = sorted.slice(middle);

  function columns(list) {
    const columns = [];
    for (const child of list) {
      if (columns.length % 2) columns.unshift(branch(child));
      else columns.push(branch(child));
    }
    return columns.join("");
  }

  return `<div class="map-canvas" style="--rows:${rows(top) + rows(bottom) + rows(others) + 1}">
    <div class="map-columns upper">${columns(top)}</div>
    ${card(root)}
    <div class="map-columns">${columns(bottom)}</div>
    ${others.length ? `<div class="map-columns separate">${others.map(branch).join("")}</div>` : ""}
    <svg aria-hidden="true">
      <defs>
        ${arrow("map-arrow", "--viewer-subtle")}
        ${arrow("map-arrow-active", "--viewer-accent-text")}
      </defs>
      ${edges.map(connector).join("")}
    </svg>
  </div>`;
}

function details({ id, name, summary, example, related, links, sections }) {
  const references = Array.from(related, (other) => {
    const outgoing = links.get(other.id);
    const incoming = other.links.get(id);
    const arrow =
      outgoing && incoming ? "↔" : outgoing ? "→" : incoming ? "←" : "";
    const label = [outgoing, incoming]
      .filter(Boolean)
      .join(" / ")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;");
    return `<a href="#${other.id}">${arrow} ${other.label}<small>${label}</small></a>`;
  });
  const groups = Array.from(sections, ([key, { title, html }]) => {
    const href = key.replace("#", ".html#");
    return `<div class="map-group"><h3><a href="./${href}">${title}</a><small></small></h3>${html}</div>`;
  });
  return `<section data-component="${id}" hidden>
    <div class="map-intro">
      <h2>${name}</h2>
      <a href="./${id}.html">Read documentation →</a>
      ${summary}
    </div>
    ${references.length ? `<div class="map-related">${references.join("")}</div>` : ""}
    ${example ? `<details><summary>Example</summary>${example}</details>` : ""}
    ${
      groups.length
        ? `<div class="map-tools">
      <input type="search" placeholder="Filter options and methods…" aria-label="Filter ${name} reference">
      <span role="status"></span>
      <button type="button">↑ Back to map</button>
    </div>
    ${groups.join("")}`
        : ""
    }
  </section>`;
}

export function renderComponentMap(pages) {
  const { trees, nodes, edges } = componentTree(pages);
  const options = nodes.map(
    ({ id, label }) => `<option value="${id}">${label}</option>`,
  );
  return {
    outline: "",
    article: `<div id="component-map">
      <header>
        <h1>Component map</h1>
        <input type="search" placeholder="Find in map…" aria-label="Find a component or option">
        <span role="status">${nodes.length} components</span>
        <select aria-label="Select a component">${options.join("")}</select>
      </header>
      ${diagram(trees, edges)}
      <div class="map-details">${nodes.map(details).join("")}</div>
    </div>
    <script type="module" src="/examples/docs/map.js"></script>`,
  };
}
