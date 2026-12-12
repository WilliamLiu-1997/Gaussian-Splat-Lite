export { buildRegions } from "./split.js";

export class Levels {
  constructor(levels) {
    this.levels = levels;
    this.starts = [];
    this.length = 0;
    this.workspace = levels[0].workspace;
    for (const level of levels) {
      this.starts.push(this.length);
      this.length += level.length;
    }
  }
}

export function finishTree(root) {
  const stack = [root];
  while (stack.length) {
    const node = stack.at(-1);
    if (node.children && node.children[0].count !== undefined) {
      stack.push(...node.children);
      continue;
    }
    stack.pop();
    if (node.children)
      for (const child of node.children)
        for (let d = 0; d < 3; d++) {
          node.bound.min[d] = Math.min(node.bound.min[d], child.bound.min[d]);
          node.bound.max[d] = Math.max(node.bound.max[d], child.bound.max[d]);
        }
    node.start = undefined;
    node.count = undefined;
  }
  return root;
}
