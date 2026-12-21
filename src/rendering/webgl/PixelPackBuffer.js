export class PixelPackBuffer {
  constructor(gl) {
    this.gl = gl;
    this.buffer = gl.createBuffer();
    if (!this.buffer)
      throw new Error("Could not allocate WebGL readback buffer");
    this.capacity = 0;
  }

  withBinding(run) {
    const { gl } = this;
    const pack = gl.PIXEL_PACK_BUFFER;
    const previous = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    gl.bindBuffer(pack, this.buffer);
    try {
      run(gl, pack);
    } finally {
      gl.bindBuffer(pack, previous);
    }
  }

  queue(width, height, format, type, byteLength) {
    this.withBinding((gl, pack) => {
      if (this.capacity < byteLength) {
        gl.bufferData(pack, byteLength, gl.STREAM_READ);
        this.capacity = byteLength;
      }
      gl.readPixels(0, 0, width, height, format, type, 0);
    });
  }

  read(destination) {
    this.withBinding((gl, pack) => gl.getBufferSubData(pack, 0, destination));
  }

  dispose() {
    this.gl.deleteBuffer(this.buffer);
  }
}
