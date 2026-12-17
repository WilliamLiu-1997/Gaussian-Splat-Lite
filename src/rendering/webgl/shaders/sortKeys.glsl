#pragma main
uvec4 sortPass(uint rowBase, usampler2DArray depths, uint width, uint count, uint front, uint radial, uint compact, uint flip) {
    uint index = tileIndex(width, count, rowBase);
    if (index >= count) return uvec4(0xffffffffu);
    uvec3 dims = uvec3(textureSize(depths, 0));
    uint row = index >> log2PowerOfTwo(dims.x);
    uint layer = dims.z > 1u ? row / dims.y : 0u;
    ivec3 p = ivec3(index & (dims.x - 1u), row - layer * dims.y, layer);
    if (flip != 0u) p.y = int(dims.y) - 1 - p.y;
    uint bits = texelFetch(depths, p, 0).r;

    bool behind = radial != 0u ? bits >= 0x80000000u : bits >= floatBitsToUint(-10.0);
    if ((bits & 0x7fffffffu) >= 0x7f800000u || (compact != 0u && behind))
        return uvec4(0xffffffffu);

    if (radial != 0u) bits &= 0x7fffffffu;
    uint ascending = bits >= 0x80000000u ? ~bits : bits ^ 0x80000000u;
    uint key = front != 0u ? ascending : ~ascending;
    return uvec4(key, index, 0u, 0u);
}
