#include <splatCoverage>

flat in uint vPickId;
uniform float pickAlpha;
uniform float near;
uniform float far;
layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 pickDepth;
vec4 packBytes(uint word) {
    return vec4((uvec4(word) >> uvec4(0, 8, 16, 24)) & 255u) / 255.0;
}

void main() {
    splatCoverage(pickAlpha);
    fragColor = packBytes(vPickId);
    pickDepth = packBytes(vSplat.x);
    #ifndef USE_REVERSED_DEPTH_BUFFER
    gl_FragDepth = (uintBitsToFloat(vSplat.x) - near) / (far - near);
    #endif
}
