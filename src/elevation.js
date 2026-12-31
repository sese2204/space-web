// Measured heights, packed without loss: each sample is kept as what it differs
// from the plane through its neighbours, low bytes first, then high, gzipped.

/** Whole centimetres, row by row from the north-west, as they were measured. */
export function unfold(bytes, side) {
  const count = side * side, out = new Int16Array(count);
  if (bytes.length !== count * 2) throw Error('Invalid elevation grid');
  for (let y = 0, i = 0; y < side; y++)
    for (let x = 0; x < side; x++, i++) {
      const code = bytes[i] | (bytes[count + i] << 8), off = (code >>> 1) ^ -(code & 1);
      const plane = x && y ? out[i - 1] + out[i - side] - out[i - side - 1] : x ? out[i - 1] : y ? out[i - side] : 0;
      out[i] = plane + off; // wraps at 16 bits, as the packing did
    }
  return out;
}

export async function unpackHeights(body, side) {
  const plain = new Response(body).body.pipeThrough(new DecompressionStream('gzip'));
  return unfold(new Uint8Array(await new Response(plain).arrayBuffer()), side);
}
