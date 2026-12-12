function comparePriority(a, b) {
  return a.key - b.key || b.level - a.level || a.id - b.id;
}

/** Walk only the refinements reached by the shared distance/budget scale. */
export function selectLodTree(inputs, request) {
  const heap = [];
  const push = (item) => {
    let i = heap.length;
    heap.push(item);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (comparePriority(heap[parent], item) <= 0) break;
      heap[i] = heap[parent];
      i = parent;
    }
    heap[i] = item;
  };
  const pop = () => {
    const first = heap[0];
    const last = heap.pop();
    if (heap.length) {
      let i = 0;
      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1;
        if (
          child + 1 < heap.length &&
          comparePriority(heap[child + 1], heap[child]) < 0
        )
          child++;
        if (comparePriority(last, heap[child]) <= 0) break;
        heap[i] = heap[child];
        i = child;
      }
      heap[i] = last;
    }
    return first;
  };
  const selected = new Map();
  let total = 0;
  const states = inputs.map((input, source) => {
    const settings = request.sources[source];
    return {
      ...input,
      source,
      settings,
      cameras: input.visibility.prepareCameras(
        request.view,
        settings.transform,
      ),
    };
  });
  const visit = (state, node, parentKey = Number.NEGATIVE_INFINITY) => {
    const { index, visibility, cameras, settings, nodeBase } = state;
    const distance = visibility.measure(
      node,
      cameras,
      settings.lodBehindPenalty,
    );
    const level = index.ranges[node * 4];
    const key = Math.max(
      parentKey,
      Math.log(distance / settings.lodBaseDistance) -
        (level - 1) * Math.log(settings.lodMultiplier),
    );
    const item = { state, node, id: nodeBase + node, level, key, distance };
    selected.set(item.id, item);
    if (
      index.childOffsets[node] !== index.childOffsets[node + 1] &&
      (request.splatBudgetMode !== "limit" || key < 0)
    )
      push(item);
  };

  for (const state of states) {
    const { index } = state;
    for (const n of index.roots) {
      visit(state, n);
      total += index.ranges[n * 4 + 3];
    }
  }

  while (heap.length) {
    const { state, node, id, key } = pop();
    const { childOffsets, children, ranges } = state.index;
    const start = childOffsets[node];
    const end = childOffsets[node + 1];
    let delta = -ranges[node * 4 + 3];
    for (let i = start; i < end; i++) delta += ranges[children[i] * 4 + 3];
    if (total + delta > request.budget) break;

    total += delta;
    selected.delete(id);
    for (let i = start; i < end; i++) visit(state, children[i], key);
  }

  const ordered = [...selected.values()].sort(
    (a, b) =>
      a.distance - b.distance ||
      a.state.source - b.state.source ||
      a.node - b.node,
  );
  const result = new Uint32Array(ordered.length * 2);
  ordered.forEach(({ state, id }, i) => {
    result[i * 2] = state.settings.id;
    result[i * 2 + 1] = id;
  });
  return result;
}
