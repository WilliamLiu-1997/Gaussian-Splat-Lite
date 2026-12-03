/** Cache stereo preparation per renderer and modifier program across XR sessions. */
export class StereoProjection {
  constructor(compile, onChange) {
    this.compile = compile;
    this.onChange = onChange;
    this.states = new WeakMap();
    this.startup = null;
  }

  get started() {
    return this.startup?.size === 0;
  }

  state(program, retry = false) {
    const key = program ?? this;
    let state = this.states.get(key);
    if (!state || (retry && state.error)) {
      state = { ready: false, error: null };
      this.states.set(key, state);
      state.work = this.compile(program)
        .then(
          () => {
            state.ready = true;
          },
          (error) => {
            state.error = error;
          },
        )
        .then(() => {
          this.startup?.delete(state);
          if (this.started) this.onChange();
        });
    }
    return state;
  }

  async prepare(program) {
    const state = this.state(program, true);
    await state.work;
    if (state.error) throw state.error;
  }

  start(programs) {
    const states = [this.state(null, true)];
    for (const program of programs) states.push(this.state(program, true));
    this.startup = new Set(states.filter((state) => !state.ready));
    if (this.started) this.onChange();
  }

  ready(program) {
    const state = this.state(program);
    if (state.error) throw state.error;
    return state.ready;
  }

  modifiersReady(accumulator, cameras) {
    let ready = true;
    for (const { node } of accumulator.mapping) {
      if (
        node.shaderModifierStack &&
        cameras.some((c) => c.layers.test(node.layers))
      ) {
        const compiled = accumulator.modifierPrograms.acquire(
          node.shaderModifierStack,
          (program) => this.ready(program),
        );
        if (!compiled) ready = false;
      }
    }
    return ready;
  }
}
