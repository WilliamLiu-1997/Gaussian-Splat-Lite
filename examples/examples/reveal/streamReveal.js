// Bind once per input. Its current and future batches share the animated modifier.
export function streamReveal(scheduler, sourceId, modifier, dispose) {
  function addToSource({ sourceId: id }) {
    const { meshModifiers } = scheduler.getSourceSettings(id);
    scheduler.setSourceSettings(id, {
      meshModifiers: [...meshModifiers, modifier],
    });
  }

  function sourceRemoved(event) {
    if (event.sourceId === sourceId) dispose();
  }

  scheduler.addEventListener("dispose", dispose);
  if (sourceId !== undefined)
    scheduler.addEventListener("sourceremoved", sourceRemoved);

  return {
    attach() {
      if (sourceId !== undefined) {
        addToSource({ sourceId });
      } else {
        scheduler.addEventListener("sourceadded", addToSource);
        for (const id of scheduler.sourceIds) addToSource({ sourceId: id });
      }
    },
    detach() {
      scheduler.removeEventListener("dispose", dispose);
      scheduler.removeEventListener("sourceremoved", sourceRemoved);
      scheduler.removeEventListener("sourceadded", addToSource);
      for (const id of scheduler.sourceIds) {
        if (sourceId !== undefined && sourceId !== id) continue;
        const { meshModifiers } = scheduler.getSourceSettings(id);
        if (meshModifiers.includes(modifier))
          scheduler.setSourceSettings(id, {
            meshModifiers: meshModifiers.filter((item) => item !== modifier),
          });
      }
    },
  };
}
