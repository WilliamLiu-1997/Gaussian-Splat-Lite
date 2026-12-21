// The marker extends 2px beyond the line so the stroke stops inside the tip.
const arrowRefX = 3;

function branchPath(a, b, root, width, startGap, endGap) {
  const down = b.y > a.y;
  const direction = down ? 1 : -1;
  const y = (down ? a.bottom : a.y) + direction * startGap;

  if (a === root) {
    const end = (down ? b.y : b.bottom) - direction * endGap;
    const x = (b.x + b.right) / 2;
    const start = a.x + (a.right - a.x) * (x / width);
    if (Math.abs(x - start) < 1) return `M${x} ${y} V${end}`;

    // Leave a straight segment under the arrowhead.
    const from = startGap ? y + direction * arrowRefX : y;
    const to = endGap ? end - direction * arrowRefX : end;
    const mid = (from + to) / 2;
    const radius = Math.min(
      5,
      Math.abs(to - from) / 2,
      Math.abs(x - start) / 2,
    );
    const dx = Math.sign(x - start) * radius;
    const dy = direction * radius;
    return `M${start} ${y} V${mid - dy} q0 ${dy} ${dx} ${dy} H${x - dx} q${dx} 0 ${dx} ${dy} V${end}`;
  }

  const x = a.x + (b.x - a.x) / 3;
  const end = (b.y + b.bottom) / 2;
  const tip = b.x - Math.min(endGap, (b.x - x) / 2);
  const radius = Math.min(5, tip - x - (endGap ? arrowRefX : 0));
  return `M${x} ${y} V${end - direction * radius} Q${x} ${end} ${x + radius} ${end} H${tip}`;
}

// Route links outside the tree through the gaps between columns.
function crossPath(a, b, root, gap, startGap, endGap) {
  const left = a.right < b.x;
  const right = b.right < a.x;
  const x1 = right ? a.x - startGap : a.right + startGap;
  const x2 = left ? b.x - endGap : b.right + endGap;
  const lane1 = right ? a.column.left : a.column.right;
  const lane2 = left ? b.column.left : b.column.right;
  const y1 = (a.y + a.bottom) / 2;
  const y2 = (b.y + b.bottom) / 2;
  const y = y1 < root.y ? root.y - gap : root.bottom + gap;
  const bridge = Math.abs(lane1 - lane2) < 1 ? "" : `V${y} H${lane2}`;
  return `M${x1} ${y1} H${lane1} ${bridge} V${y2} H${x2}`;
}

export function drawLinks(canvas, nodes, paths) {
  const svg = canvas.querySelector("svg").getBoundingClientRect();
  const style = getComputedStyle(canvas);
  const gap = parseFloat(style.rowGap) / 2;
  const inset = parseFloat(style.paddingInlineStart) / 2;
  const columns = canvas.querySelector(".map-columns");
  const pad = parseFloat(getComputedStyle(columns).columnGap) / 2;
  const clearance = Math.min(5, pad - arrowRefX);
  const boxes = new Map();
  for (const [id, node] of nodes) {
    const { left, top, right, bottom } = node.getBoundingClientRect();
    const box = {
      x: left - svg.left,
      y: top - svg.top,
      right: right - svg.left,
      bottom: bottom - svg.top,
    };
    const branch = node.closest(".map-columns > .map-branch");
    if (branch) {
      const col = branch.getBoundingClientRect();
      box.column = {
        left: Math.max(inset, col.left - svg.left - pad),
        right: Math.min(svg.width - inset, col.right - svg.left + pad),
      };
    }
    boxes.set(id, box);
  }

  const root = boxes.get(
    canvas.querySelector(":scope > .map-node").hash.slice(1),
  );
  for (const path of paths) {
    const [a, b] = path.dataset.link.split(" ").map((id) => boxes.get(id));
    const startGap = path.hasAttribute("marker-start") ? clearance : 0;
    const endGap = path.hasAttribute("marker-end") ? clearance : 0;
    const d = path.classList.contains("cross")
      ? crossPath(a, b, root, gap, startGap, endGap)
      : branchPath(a, b, root, svg.width, startGap, endGap);
    path.setAttribute("d", d);
  }
}
