precision highp float;
precision highp int;
precision highp usampler2DArray;
#include <splatDefines>

uniform sampler2D ids;
uniform sampler2D depths;
#ifdef GSL_PICK_POINTS
uniform highp usampler2D coords;
#endif
#ifdef GSL_PICK_ATTRIBUTES
uniform usampler2DArray splats;
uniform usampler2DArray splats2;
uniform uvec4 splatLayout;
#endif
out vec4 result;

void main() {
    int word = int(gl_FragCoord.x);
    ivec2 pixel = ivec2(0);
#ifdef GSL_PICK_POINTS
    pixel = ivec2(texelFetch(coords, ivec2(int(gl_FragCoord.y), 0), 0).xy);
    pixel.y = textureSize(ids, 0).y - 1 - pixel.y;
#endif
    vec4 hit = texelFetch(ids, pixel, 0);
    result = word == 0 ? hit : texelFetch(depths, pixel, 0);
#ifdef GSL_PICK_ATTRIBUTES
    if (word < 2) return;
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
        vec4(exp(decodeAccumulatorLnScales(first, second)), alphaShape.x),
        decodeQuatSmallestThree32(first.z),
        vec4(decodeAccumulatorRgb(second), 0.0)
    );
    int lane = word - 2;
    uint bits = floatBitsToUint(attributes[lane / 4][lane % 4]);
    result = vec4((uvec4(bits) >> uvec4(0, 8, 16, 24)) & 255u) / 255.0;
#endif
}
