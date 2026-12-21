// Descend to the child containing this output rank, leaving its local rank.
uint child(uvec4 ends, inout uint rank) {
    uint j = uint(ends.x <= rank) + uint(ends.y <= rank) + uint(ends.z <= rank);
    rank -= uvec4(0u, ends.xyz)[j];
    return j;
}

// GLSL ES 3.00 has no bitCount. Reuse the partial counts at each descent.
uint selectLane(uint mask, uint rank) {
    uint pairs = mask - ((mask >> 1u) & 0x55555555u);
    uint quads = (pairs & 0x33333333u) + ((pairs >> 2u) & 0x33333333u);
    uint bytes = (quads + (quads >> 4u)) & 0x0f0f0f0fu;
    uint ends = bytes * 0x01010101u;
    uint lane = 8u * child((uvec4(ends) >> uvec4(0, 8, 16, 24)) & 255u, rank);

    uint firstFour = (quads >> lane) & 15u;
    uint evenPairs = (pairs >> lane) & 0x33u;
    uvec4 pairEnds = uvec4(evenPairs & 3u, firstFour, firstFour + (evenPairs >> 4u), 0u);
    lane += 2u * child(pairEnds, rank);
    return lane + uint(rank >= ((mask >> lane) & 1u));
}

uint descend(usampler2D level, uint group, uint digit, inout uint rank) {
    uvec4 ends = texelFetch(level, levelAddress(group, digit, 16u), 0);
    return group * 4u + child(ends, rank);
}

#pragma main
uvec4 sortPass(uint rowBase, usampler2DArray pairs, usampler2D ranges, uint count, uint outputCount, uint buildRanges, usampler2D masks, usampler2D leaves, usampler2D digits, LEVEL_TEXTURES) {
    uint rank = buildRanges != 0u ? pixelIndex() * 128u
        : tileIndex(uint(textureSize(pairs, 0).x), outputCount, rowBase);
    if (rank >= outputCount) return uvec4(0xffffffffu);

    // Each sample names a digit, a 2048-key subtree and its output interval.
    uvec4 span = uvec4(0u);
    bool cached = buildRanges == 0u;
    if (cached) {
        uint slot = rank / 128u;
        span = texelFetch(ranges, address(slot), 0);
        if (rank >= span.w) {
            uvec4 next = texelFetch(ranges, address(slot + 1u), 0);
            // The low four bits hold the digit. Two groups apart leaves one gap owner.
            if (rank < next.z && next.y == span.y + 32u) {
                span = uvec4(0u, span.y + 16u, span.w, next.z);
                cached = false;
            } else span = next;
        }
    }

    uint digit = span.y & 15u;
    uint group = span.y >> 4u;
    if (rank >= span.z && rank < span.w) {
        rank -= span.z;
        // A uniform subtree preserves all of its input ranks.
        if (span.w - span.z == 2048u)
            return texelFetch(pairs, tileAddress(group * 2048u + rank, pairs, count), 0);
    } else {
        // A run between the two samples still needs an exact tree descent.
        cached = false;
        uint outputRank = rank;
        uvec4 totals = texelFetch(digits, ivec2(4, 0), 0);
        digit = child(totals, rank);
        digit = digit * 4u + child(texelFetch(digits, address(digit), 0), rank);
        group = 0u;
        DESCEND_LEVELS
        if (buildRanges != 0u) {
            uint start = outputRank - rank;
            uvec4 ends = texelFetch(level1, levelAddress(group, digit, 16u), 0);
            // The first three prefixes are at most 512, 1024 and 1536.
            uint prefix = ends.x | (ends.y << 10u) | (ends.z << 21u);
            return uvec4(prefix, (group << 4u) | digit, start, start + ends.w);
        }
    }

    if (cached) {
        uvec4 ends = uvec4(span.x & 1023u, (span.x >> 10u) & 2047u, span.x >> 21u, 0u);
        group = group * 4u + child(ends, rank);
    } else {
        group = descend(level1, group, digit, rank);
    }
    group = descend(level0, group, digit, rank);
    uvec4 ends = texelFetch(leaves, levelAddress(group, digit >> 2u, 4u), 0);
    group = group * 4u + child((ends >> ((digit & 3u) * 8u)) & 255u, rank);
    ivec3 base = tileAddress(group * 32u, pairs, count);
    uvec4 planes = texelFetch(masks, maskAddress(group), 0);
    uvec4 matchBits = planes ^ (uvec4(notEqual(uvec4(digit) & uvec4(1, 2, 4, 8), uvec4(0))) - 1u);
    uint lane = selectLane(matchBits.x & matchBits.y & matchBits.z & matchBits.w, rank);
    return texelFetch(pairs, base + ivec3(lane & 3u, lane >> 2u, 0), 0);
}
