#pragma main
uvec4 sortPass(usampler2D pairs, uint shift, uint count, out uvec4 masks) {
    uint start = maskIndex() * 32u;
    masks = uvec4(0u);
    if (start >= count) return uvec4(0u);

    // The last group is padded with 0xffffffff keys, which sort to the end.
    uvec2 size = tileLayout(uint(textureSize(pairs, 0).x), count);
    ivec2 base = tileAddress(start, size);
    uvec4 counts = uvec4(0u);

    // One byte per digit. Four bit planes identify matching lanes within this group.
    for (uint i = 0u; i < 32u; ++i) {
        ivec2 lane = ivec2(i & 3u, i >> 2u);
        uint digit = (texelFetch(pairs, base + lane, 0).x >> shift) & 15u;
        counts += uvec4(equal(uvec4(0, 1, 2, 3), uvec4(digit >> 2u))) << ((digit & 3u) * 8u);
        masks |= uvec4(notEqual(uvec4(digit) & uvec4(1, 2, 4, 8), uvec4(0))) << i;
    }
    return counts;
}
