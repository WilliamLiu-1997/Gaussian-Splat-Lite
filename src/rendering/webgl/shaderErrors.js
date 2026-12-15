// Three reports link failures through one callback per renderer, even when
// several shaders are compiling in parallel. Only inspect source on failure.
const listeners = new WeakMap();

function listen(debug) {
  const { checkShaderErrors, onShaderError } = debug;
  const checks = new Set();

  function report(gl, program, vertex, fragment) {
    const source = gl.getShaderSource(fragment);
    const log = [
      gl.getShaderInfoLog(fragment),
      gl.getShaderInfoLog(vertex),
      gl.getProgramInfoLog(program),
    ]
      .filter(Boolean)
      .join("\n");
    let error;
    for (const check of checks) {
      if (!source.includes(check.program.glslTag)) continue;
      error ??= new Error(`Splat modifier shader failed to compile\n${log}`);
      check.error = error;
    }

    if (!checkShaderErrors) return;
    if (!onShaderError && !error) console.error("WebGL shader error", log);
    try {
      onShaderError?.call(debug, gl, program, vertex, fragment);
    } catch (cause) {
      // Throwing in Three's async link callback would leave compileAsync pending.
      if (!error) throw cause;
      error.cause = cause;
    }
  }

  debug.checkShaderErrors = true;
  debug.onShaderError = report;
  const listener = {
    checks,
    release(check) {
      checks.delete(check);
      if (checks.size) return;
      listeners.delete(debug);
      if (debug.onShaderError === report) debug.onShaderError = onShaderError;
      debug.checkShaderErrors = checkShaderErrors;
    },
  };
  listeners.set(debug, listener);
  return listener;
}

export function watchShaderErrors(renderer, generator) {
  const program = generator.pendingProgram;
  if (!program) return null;
  const listener = listeners.get(renderer.debug) ?? listen(renderer.debug);
  const check = {
    program,
    error: null,
    finish() {
      if (this.error) throw this.error;
      generator.pendingProgram = null;
    },
    dispose() {
      listener.release(this);
      // Release the failed material only after Three's link callback returns.
      if (this.error) program.fail(this.error);
    },
  };
  listener.checks.add(check);
  return check;
}
