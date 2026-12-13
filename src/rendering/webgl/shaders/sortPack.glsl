#pragma main
uvec4 sortPass(usampler2D pairs, uint count) {
    uint start = pixelIndex() * 4u;
    if (start >= count) return uvec4(0xffffffffu);
    uvec2 size = tileLayout(uint(textureSize(pairs, 0).x), count);
    ivec2 p = tileAddress(start, size);
    return uvec4(texelFetch(pairs, p, 0).y,
                 texelFetch(pairs, p + ivec2(1, 0), 0).y,
                 texelFetch(pairs, p + ivec2(2, 0), 0).y,
                 texelFetch(pairs, p + ivec2(3, 0), 0).y);
}
