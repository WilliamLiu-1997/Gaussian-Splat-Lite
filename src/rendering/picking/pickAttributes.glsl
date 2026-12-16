precision highp float;
precision highp int;
precision highp usampler2DArray;
#include <splatDefines>

uniform highp sampler2D hits;
uniform usampler2DArray splats;
uniform usampler2DArray splats2;
uniform uvec4 splatLayout;
out vec4 result;

void main() {
    ivec2 pixel = ivec2(gl_FragCoord.xy);
    int word = pixel.x;
    if (word < 2) {
        result = texelFetch(hits, pixel, 0);
        return;
    }
    vec4 hit = texelFetch(hits, ivec2(0, pixel.y), 0);
    uvec4 bytes = uvec4(hit * 255.0 + 0.5);
    uint id = bytes.x | (bytes.y << 8u) | (bytes.z << 16u) | (bytes.w << 24u);
    if (id == 0u) discard;
    uint index = id - 1u;
    uint row = index >> splatLayout.w;
    uint layer = row / splatLayout.y;
    ivec3 texel = ivec3(index & (splatLayout.x - 1u), row - layer * splatLayout.y, layer);
    uvec4 first = texelFetch(splats, texel, 0);
    uvec2 second = texelFetch(splats2, texel, 0).xy;
    vec2 alphaShape = decodeAccumulatorAlphaShape(first);
    mat4 attributes = mat4(
        vec4(decodeAccumulatorCenter(first), alphaShape.y),
        vec4(exp(decodeAccumulatorLnScales(first)), alphaShape.x),
        decodeQuatSmallestThree32(second.y),
        vec4(decodeAccumulatorRgb(first, second), 0.0)
    );
    int lane = word - 2;
    uint bits = floatBitsToUint(attributes[lane / 4][lane % 4]);
    result = vec4((uvec4(bits) >> uvec4(0, 8, 16, 24)) & 255u) / 255.0;
}
