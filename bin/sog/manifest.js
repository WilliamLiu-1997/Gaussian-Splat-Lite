import { Buffer } from "#gsl/host";

// Only the binary region tree and filenames grow with the number of chunks.
function* parts(manifest) {
  let separator = "{";
  for (const [key, value] of Object.entries(manifest)) {
    if (value === undefined) continue;
    yield `${separator}${JSON.stringify(key)}:`;
    separator = ",";
    if (key === "filenames") {
      yield "[";
      for (let i = 0; i < value.length; i++)
        yield (i ? "," : "") + JSON.stringify(value[i]);
      yield "]";
    } else if (key === "tree") {
      const stack = [value];
      while (stack.length) {
        const node = stack.pop();
        if (typeof node === "string") yield node;
        else if (node.children) {
          yield `{"bound":${JSON.stringify(node.bound)},"children":[`;
          stack.push("]}", node.children[1], ",", node.children[0]);
        } else yield JSON.stringify(node);
      }
    } else yield JSON.stringify(value);
  }
  yield "}";
}

export async function writeManifest(manifest, write) {
  let text = "";
  for (const part of parts(manifest)) {
    text += part;
    if (text.length >= 256 * 1024) {
      await write(Buffer.from(text));
      text = "";
    }
  }
  if (text) await write(Buffer.from(text));
}
