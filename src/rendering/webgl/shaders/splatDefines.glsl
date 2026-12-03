const uint SPLAT_TEX_WIDTH_BITS = 11u;
const uint SPLAT_TEX_HEIGHT_BITS = 11u;
const uint SPLAT_TEX_LAYER_BITS = SPLAT_TEX_WIDTH_BITS + SPLAT_TEX_HEIGHT_BITS;

const uint SPLAT_TEX_WIDTH = 1u << SPLAT_TEX_WIDTH_BITS;
const uint SPLAT_TEX_HEIGHT = 1u << SPLAT_TEX_HEIGHT_BITS;

const uint SPLAT_TEX_WIDTH_MASK = SPLAT_TEX_WIDTH - 1u;
const uint SPLAT_TEX_HEIGHT_MASK = SPLAT_TEX_HEIGHT - 1u;

const float PI = 3.1415926535897932384626433832795;

vec3 srgbToLinear(vec3 rgb) {
    // Match Three's sRGB transfer.
    return mix(
        pow(rgb * 0.9478672986 + vec3(0.0521327014), vec3(2.4)),
        rgb * 0.0773993808, lessThanEqual(rgb, vec3(0.04045)));
}

uint encodeQuatSmallestThree32(vec4 q) {
    q = normalize(q);
    vec4 magnitudes = abs(q);
    uint omitted = 0u;
    float largest = magnitudes.x;
    if (magnitudes.y > largest) { omitted = 1u; largest = magnitudes.y; }
    if (magnitudes.z > largest) { omitted = 2u; largest = magnitudes.z; }
    if (magnitudes.w > largest) { omitted = 3u; }
    if (q[omitted] < 0.0) q = -q;
    vec3 kept = omitted == 0u ? q.yzw : omitted == 1u ? q.xzw : omitted == 2u ? q.xyw : q.xyz;
    vec3 scaled = kept * 722.6631303726516;
    // Nearest integer, ties away from zero; negative fields use two's complement.
    uvec3 quantized = uvec3(ivec3(sign(scaled) * floor(abs(scaled) + 0.5))) & 0x3ffu;
    return (omitted << 30u) | (quantized.z << 20u) | (quantized.y << 10u) | quantized.x;
}

vec4 decodeQuatSmallestThree32(uint word) {
    uint omitted = word >> 30u;
    ivec3 fields = ivec3(uvec3(word, word >> 10u, word >> 20u) & 0x3ffu);
    vec3 kept = vec3((fields ^ 0x200) - 0x200) * 0.0013837706089756314;
    float missing = sqrt(1.0 - dot(kept, kept));
    return omitted == 0u ? vec4(missing, kept) :
        omitted == 1u ? vec4(kept.x, missing, kept.yz) :
        omitted == 2u ? vec4(kept.xy, missing, kept.z) : vec4(kept, missing);
}

vec3 decodeSplatCenter(uvec4 splatData) {
    return vec3(
        uintBitsToFloat(splatData.x),
        uintBitsToFloat(splatData.y),
        uintBitsToFloat(splatData.z)
    );
}

// Camera-relative 24-byte accumulator record. `first` holds everything culling
// reads: 20-bit center axes x, y and z followed by the low 4 bits of their
// exponent in x and y, the quaternion in z, and in w alpha (11), shape (10),
// renderer modifiers off (1), center exponent high (2) and ln scale z high
// (8). `second` holds RGB (3 x 11), the RGB range (3) and ln scales (3 x 12,
// -20..20). An unused record has zero alpha with renderer modifiers off, so
// that no modifier can show it.
const uint ACCUMULATOR_MODIFIERS_OFF = 0x200000u;

// Three 20-bit sign-magnitude axes in xyz and their shared 6-bit exponent in
// w: integers times 2^(exponent - 39), so steps of 2^-39 below 2^-20 and
// magnitudes up to 2^43. The largest axis sets the step, 2^-19 of its
// magnitude at most: finer steps on the smaller axes would not make the
// position more exact.
uvec4 encodeCenter(vec3 center) {
    vec3 magnitude = abs(center);
    float largest = max(magnitude.x, max(magnitude.y, magnitude.z));
    // Not-a-number and out-of-range centers take the largest exponent.
    uint exponent = uint(clamp(int(floatBitsToUint(largest) >> 23u) - 106, 0, 63));
    float scale = uintBitsToFloat((166u - exponent) << 23u);
    // Rounding can carry the largest axis into the next exponent.
    if (largest * scale + 0.5 >= 524288.0 && exponent < 63u) {
        exponent += 1u;
        scale *= 0.5;
    }
    uvec3 steps = uvec3(min(magnitude * scale + 0.5, 524287.0));
    uvec3 sign = (floatBitsToUint(center) >> 31u) << 19u;
    return uvec4(steps | sign, exponent);
}

uint encodeLnScale(float value) {
    // Below -25 a scale is zero, which keeps flat Splats flat.
    if (!(value >= -25.0)) return 0u;
    return uint(clamp((value + 20.0) * 102.35 + 1.5, 1.0, 4095.0));
}

// Three 11-bit channels in xyz and the range they share in w. Range 0 holds
// 0..4 in steps of 1/512. Ranges 1 to 7 are signed, in steps of
// 2^(2 range - 11): 1/512 below 2, then four times coarser per range, up to
// 8184.
uvec4 encodeRgb(vec3 rgb) {
    uint range = 0u;
    float invStep = 512.0;
    float bias = 0.0;
    float lowest = min(rgb.r, min(rgb.g, rgb.b));
    float highest = max(rgb.r, max(rgb.g, rgb.b));
    // Written so that not-a-number takes the signed path.
    if (!(lowest >= 0.0 && highest < 4.0 - 0.5 / 512.0)) {
        float largest = max(highest, -lowest);
        range = min((max(floatBitsToUint(largest) >> 23u, 126u) - 124u) >> 1u, 7u);
        invStep = uintBitsToFloat((138u - (range << 1u)) << 23u);
        bias = 1024.0;
    }
    return uvec4(uvec3(clamp(rgb * invStep + bias, 0.0, 2047.0) + 0.5), range);
}

void encodeMeshSplat(
    out uvec4 first, out uvec2 second,
    vec3 center, vec3 lnScales, vec4 quaternion, vec4 rgba, float shapeAmount,
    bool renderModifiersEnabled
) {
    uvec4 axes = encodeCenter(center);
    uvec2 alphaShape = uvec2(
        clamp(vec2(rgba.a, shapeAmount), 0.0, 1.0) * vec2(2047.0, 1023.0) + 0.5
    );
    uvec4 rgb = encodeRgb(rgba.rgb);
    uint lnX = encodeLnScale(lnScales.x);
    uint lnY = encodeLnScale(lnScales.y);
    uint lnZ = encodeLnScale(lnScales.z);
    first = uvec4(
        axes.x | (axes.y << 20u),
        (axes.y >> 12u) | (axes.z << 8u) | (axes.w << 28u),
        encodeQuatSmallestThree32(quaternion),
        alphaShape.x | (alphaShape.y << 11u)
            | (renderModifiersEnabled ? 0u : ACCUMULATOR_MODIFIERS_OFF)
            | ((axes.w >> 4u) << 22u) | ((lnZ >> 4u) << 24u)
    );
    second = uvec2(
        rgb.x | (rgb.y << 11u) | (rgb.z << 22u),
        (rgb.z >> 10u) | (rgb.w << 1u) | (lnX << 4u) | (lnY << 16u) | (lnZ << 28u)
    );
}

vec3 decodeAccumulatorCenter(uvec4 first) {
    uvec3 axes = uvec3(first.x, (first.x >> 20u) | (first.y << 12u), first.y >> 8u);
    uint exponent = (first.y >> 28u) | (((first.w >> 22u) & 3u) << 4u);
    float scale = uintBitsToFloat((exponent + 88u) << 23u);
    return vec3(axes & 0x7ffffu) * scale
        * (1.0 - 2.0 * vec3((axes >> 19u) & 1u));
}

vec2 decodeAccumulatorAlphaShape(uvec4 first) {
    return vec2(uvec2(first.w, first.w >> 11u) & uvec2(0x7ffu, 0x3ffu))
        * vec2(1.0 / 2047.0, 1.0 / 1023.0);
}

vec3 decodeAccumulatorLnScales(uvec4 first, uvec2 second) {
    uvec3 codes = uvec3(
        second.y >> 4u,
        second.y >> 16u,
        (second.y >> 28u) | ((first.w >> 24u) << 4u)
    ) & 0xfffu;
    // Code 0 is a zero scale: a finite value that exp() takes to zero.
    return (vec3(codes) - 1.0) * (1.0 / 102.35) - 20.0
        - vec3(equal(codes, uvec3(0u))) * 1000.0;
}

vec3 decodeAccumulatorRgb(uvec2 second) {
    uint range = (second.y >> 1u) & 7u;
    float step = uintBitsToFloat(((max(range, 1u) << 1u) + 116u) << 23u);
    return (vec3(uvec3(
        second.x,
        second.x >> 11u,
        (second.x >> 22u) | (second.y << 10u)
    ) & 0x7ffu) - float(min(range, 1u)) * 1024.0) * step;
}

vec2 decodeSplatAlphaShapeAmount(uvec4 splatData) {
    return unpackHalf2x16(splatData.w);
}

vec3 decodeLnScales(uvec4 data) {
    return vec3(unpackHalf2x16(data.y).y, unpackHalf2x16(data.z));
}

vec4 decodeSplatRgba(uvec4 data, float alpha) {
    return vec4(unpackHalf2x16(data.x), unpackHalf2x16(data.y).x, alpha);
}

vec3 decodeSplatShRgb(uint encoded) {
    uint biasedBase = (encoded >> 27u) & 0x1fu;
    // Re-bias the exponent from the packed bias of 15 to float32's bias of 127,
    // then construct the exact power of two directly (127 - 15 = 112).
    float divisor = uintBitsToFloat((biasedBase + 112u) << 23u) / 255.0;

    vec3 rgb = vec3(uvec3(encoded & 0xffu, (encoded >> 8u) & 0xffu, (encoded >> 16u) & 0xffu));
    rgb *= divisor;

    return vec3(
        ((encoded & 0x1000000u) != 0u) ? -rgb.r : rgb.r,
        ((encoded & 0x2000000u) != 0u) ? -rgb.g : rgb.g,
        ((encoded & 0x4000000u) != 0u) ? -rgb.b : rgb.b
    );
}

// Rotate vector v by quaternion q
vec3 quatVec(vec4 q, vec3 v) {
    // Rotate vector v by quaternion q
    vec3 t = 2.0 * cross(q.xyz, v);
    return v + q.w * t + cross(q.xyz, t);
}

// Apply quaternion q1 after quaternion q2
vec4 quatQuat(vec4 q1, vec4 q2) {
    return vec4(
        q1.w * q2.x + q1.x * q2.w + q1.y * q2.z - q1.z * q2.y,
        q1.w * q2.y - q1.x * q2.z + q1.y * q2.w + q1.z * q2.x,
        q1.w * q2.z + q1.x * q2.y - q1.y * q2.x + q1.z * q2.w,
        q1.w * q2.w - q1.x * q2.x - q1.y * q2.y - q1.z * q2.z
    );
}

mat3 scaleQuaternionToMatrix(vec3 s, vec4 q) {
    // Compute the matrix of scaling by s then rotating by q
    return mat3(
        s.x * (1.0 - 2.0 * (q.y * q.y + q.z * q.z)),
        s.x * (2.0 * (q.x * q.y + q.w * q.z)),
        s.x * (2.0 * (q.x * q.z - q.w * q.y)),
        s.y * (2.0 * (q.x * q.y - q.w * q.z)),
        s.y * (1.0 - 2.0 * (q.x * q.x + q.z * q.z)),
        s.y * (2.0 * (q.y * q.z + q.w * q.x)),
        s.z * (2.0 * (q.x * q.z + q.w * q.y)),
        s.z * (2.0 * (q.y * q.z - q.w * q.x)),
        s.z * (1.0 - 2.0 * (q.x * q.x + q.y * q.y))
    );
}

ivec3 splatTexCoord(int index) {
    uint x = uint(index) & SPLAT_TEX_WIDTH_MASK;
    uint y = (uint(index) >> SPLAT_TEX_WIDTH_BITS) & SPLAT_TEX_HEIGHT_MASK;
    uint z = uint(index) >> SPLAT_TEX_LAYER_BITS;
    return ivec3(x, y, z);
}
