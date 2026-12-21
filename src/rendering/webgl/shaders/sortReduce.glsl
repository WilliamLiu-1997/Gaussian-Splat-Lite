#pragma main
uvec4 sortPass(usampler2D children, uint stride, uint count) {
    uint index = pixelIndex();
    uint bins = stride == 0u ? 4u : 16u;
    uint digit = (index >> 4u) & (bins - 1u);
    uint group = ((index / bins) & ~15u) | (index & 15u);
    uvec4 sums = uvec4(0u);
    for (uint j = 0u; j < 4u; j++) {
        if (stride == 0u) {
            // Keep the four byte counts packed for this first reduction.
            uint child = group * 4u + j;
            if (child >= count) break;
            sums[j] = texelFetch(children, maskAddress(child), 0)[digit];
        } else if (stride == 1u) {
            // Four digit prefixes and their shared root occupy five texels.
            if (index < 4u) {
                uint child = index * 4u + j;
                sums[j] = texelFetch(children, levelAddress(0u, child, 16u), 0).w;
            } else {
                for (uint i = 0u; i < 4u; i++)
                    sums[j] += texelFetch(children, levelAddress(0u, j * 4u + i, 16u), 0).w;
            }
        } else {
            uint child = group * 4u + j;
            if (child >= count) break;
            uint bin = stride == 4u ? digit >> 2u : digit;
            ivec2 p = levelAddress(child, bin, stride);
            uint total = texelFetch(children, p, 0).w;
            sums[j] = stride == 4u ? (total >> ((digit & 3u) * 8u)) & 255u : total;
        }
    }
    sums.y += sums.x;
    sums.z += sums.y;
    sums.w += sums.z;
    return sums;
}
