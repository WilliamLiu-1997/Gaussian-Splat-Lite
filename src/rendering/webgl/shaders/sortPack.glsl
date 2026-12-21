#pragma main
uvec4 sortPass(usampler2DArray pairs, uint count) {
    uint start = pixelIndex() * 4u;
    if (start >= count) return uvec4(0xffffffffu);
    ivec3 p = tileAddress(start, pairs, count);
    return uvec4(texelFetch(pairs, p, 0).y,
                 texelFetch(pairs, p + ivec3(1, 0, 0), 0).y,
                 texelFetch(pairs, p + ivec3(2, 0, 0), 0).y,
                 texelFetch(pairs, p + ivec3(3, 0, 0), 0).y);
}
