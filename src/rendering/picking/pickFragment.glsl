#include <splatCoverage>

flat in uint vPickId;
#ifdef USE_REVERSED_DEPTH_BUFFER
flat in float vPickDepth;
#endif
uniform vec2 pickPoints[GSL_PICK_POINTS];
flat in vec2 vPickCoord;
flat in vec4 vPickAxes;
uniform float near;
uniform float far;
layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 pickDepth;
vec4 packBytes(uint word) {
    return vec4((uvec4(word) >> uvec4(0, 8, 16, 24)) & 255u) / 255.0;
}

void main() {
    #ifdef GSL_PICK_SINGLE
    vec2 uv = vPickCoord;
    #else
    vec2 uv = (pickPoints[int(gl_FragCoord.y)] - vPickCoord) * mat2(vPickAxes);
    #endif
    float alpha = splatCoverage(uv).y;
    uint seed = vPickId * 0x9e3779b9u;
    seed ^= seed >> 16u;
    seed *= 0x7feb352du;
    seed ^= seed >> 15u;
    uint stride = (seed >> 8u) | 1u;
    uint rank = (seed + uint(gl_FragCoord.x) * stride) & uint(GSL_PICK_TRIALS - 1);
    float jitter = (float(seed >> 16u) + 0.5) / 65536.0;
    if (float(rank) + jitter >= alpha * float(GSL_PICK_TRIALS)) discard;
    fragColor = packBytes(vPickId);
    // Match PickMaterial's big-endian, nearest-first depth key.
    uint key = vSplat.x < 0x80000000u ? vSplat.x ^ 0x7fffffffu : vSplat.x;
    pickDepth = packBytes(key).wzyx;
    #ifdef USE_REVERSED_DEPTH_BUFFER
    gl_FragDepth = vPickDepth;
    #else
    gl_FragDepth = (uintBitsToFloat(vSplat.x) - near) / (far - near);
    #endif
}
