import { abortable } from "../runtime/abort.js";
import { getTransferable } from "../runtime/transferable.js";

function attributes({ centers, scales, colors, quaternions, opacities }) {
  if (!(centers instanceof Float32Array) || centers.length % 3 !== 0)
    throw new RangeError("Expected XYZ centers in a Float32Array");
  const count = centers.length / 3;
  for (const [array, stride] of [
    [scales, 3],
    [colors, 3],
    [quaternions, 4],
    [opacities, 1],
  ]) {
    if (
      array !== undefined &&
      (!(array instanceof Float32Array) || array.length !== count * stride)
    )
      throw new RangeError(
        "Procedural attributes must have one entry per splat",
      );
  }
  return { centers, scales, colors, quaternions, opacities };
}

async function generate(createWorker, parameters, signal) {
  const worker = createWorker();
  try {
    const reply = new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) =>
        data instanceof Error ? reject(data) : resolve(data);
      worker.onerror = (event) => {
        event.preventDefault();
        reject(event.error ?? new Error(event.message));
      };
      worker.onmessageerror = () =>
        reject(new Error("Invalid procedural worker reply"));
      worker.postMessage(parameters);
    });
    return attributes(await abortable(reply, signal));
  } finally {
    worker.terminate();
  }
}

export function prepareProceduralInput(dataOrWorker, parameters) {
  if (typeof dataOrWorker === "function")
    return (signal) => generate(dataOrWorker, parameters, signal);

  const data = attributes(dataOrWorker);
  const input = structuredClone(data, { transfer: getTransferable(data) });
  return () => input;
}
