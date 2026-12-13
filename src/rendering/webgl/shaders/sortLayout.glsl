// Linear targets have up to 4096 texels per row.
uint pixelIndex() {
    return uint(gl_FragCoord.x) + (uint(gl_FragCoord.y) << 12u);
}

ivec2 address(uint i) {
    return ivec2(i & 4095u, i >> 12u);
}

// The histogram stores 64 neighboring masks in an 8x8 tile.
uint maskIndex() {
    uvec2 p = uvec2(gl_FragCoord.xy);
    return ((p.y & ~7u) << 12u) | ((p.x & ~7u) << 3u)
        | ((p.y & 7u) << 3u) | (p.x & 7u);
}

ivec2 maskAddress(uint group) {
    return ivec2(((group >> 3u) & 4088u) | (group & 7u),
                 ((group >> 12u) & ~7u) | ((group >> 3u) & 7u));
}

// Neighboring ranks often read the same digit in nearby groups.
ivec2 levelAddress(uint group, uint digit, uint stride) {
    return address((group & ~15u) * stride + digit * 16u + (group & 15u));
}

// Texture widths and tile column counts are powers of two.
uint log2PowerOfTwo(uint value) {
    return (floatBitsToUint(float(value)) >> 23u) - 127u;
}

// A 4x8 tile holds one 32-key mask. Interleave 64 strips, four across
// and 16 down, so neighboring digits can reuse input cache lines.
uvec2 tileLayout(uint width, uint count) {
    return uvec2(width >> 4u, (count + 2047u) >> 11u);
}

uint tileIndex(uint width, uint count, uint rowBase) {
    uvec2 size = tileLayout(width, count);
    uvec2 p = uvec2(gl_FragCoord.xy);
    p.y += rowBase;
    uint columns = size.x;
    uint stripe = (p.x >> (log2PowerOfTwo(columns) + 2u)) + ((p.y >> 3u) & 15u) * 4u;
    uint tile = (p.y >> 7u) * columns + ((p.x >> 2u) & (columns - 1u));
    if (tile >= size.y) return 0xffffffffu;
    return (stripe * size.y + tile) * 32u + (p.y & 7u) * 4u + (p.x & 3u);
}

ivec3 tileAddress(uint i, usampler2DArray pairs, uint count) {
    uvec3 dims = uvec3(textureSize(pairs, 0));
    uvec2 size = tileLayout(dims.x, count);
    uint columns = size.x;
    uint tile = i >> 5u;
    uint stripe = tile / size.y;
    tile -= stripe * size.y;
    uint x = (stripe & 3u) * columns + (tile & (columns - 1u));
    uint y = (tile >> log2PowerOfTwo(columns)) * 128u + (stripe >> 2u) * 8u + ((i >> 2u) & 7u);
    uint layer = dims.z > 1u ? y / dims.y : 0u;
    return ivec3(x * 4u + (i & 3u), y - layer * dims.y, layer);
}
