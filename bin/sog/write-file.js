// Keep the producer's encoded buffer alive until the writer consumes it.
export async function writeFile(open, produce) {
  const writer = await open;
  let size = 0;
  try {
    await produce((bytes) => {
      const offset = size;
      size += bytes.byteLength;
      return writer.write(bytes, offset);
    });
  } catch (error) {
    await writer.abort();
    throw error;
  }
  await writer.close();
  return size;
}
