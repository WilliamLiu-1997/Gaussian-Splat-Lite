import { renderReference } from "./markdown.js";

export function componentTree(pages) {
  const nodes = pages
    .filter((page) => page.source && page.id !== "index")
    .map((page) => ({
      id: page.id,
      name: page.title,
      label: page.title.split(" (")[0],
      group: page.group,
      related: new Set(),
      children: [],
      ...renderReference(page),
    }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const sections = new Map(nodes.flatMap((node) => [...node.sections]));

  // Keep every connection. The spanning trees only determine placement.
  const edges = [];
  for (const node of nodes) {
    for (const id of node.links.keys()) {
      const other = byId.get(id);
      if (!other || node === other || node.related.has(other)) continue;
      node.related.add(other);
      other.related.add(node);
      edges.push([node, other]);
    }
    for (const key of node.references) {
      if (sections.has(key)) node.sections.set(key, sections.get(key));
    }
  }

  const pending = new Set(nodes);
  const trees = [];
  while (pending.size) {
    const root = [...pending].reduce((a, b) =>
      a.related.size >= b.related.size ? a : b,
    );
    trees.push(root);
    pending.delete(root);
    const queue = [root];
    for (const node of queue) {
      for (const other of node.related) {
        if (!pending.delete(other)) continue;
        node.children.push(other);
        queue.push(other);
      }
    }
  }

  return { trees, nodes, edges };
}
