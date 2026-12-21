#include <splatVertexPars>

flat out uint vPickId;
#ifdef USE_REVERSED_DEPTH_BUFFER
flat out float vPickDepth;
#endif
uniform vec4 pickCrop;
uniform vec4 pickBounds;
uniform float near;
uniform float far;
uniform uint pickBase;
uniform vec2 pickPoints[GSL_PICK_POINTS];
uniform int pickPointCount;
uniform vec4 pickAxis;
uniform int pickBins[GSL_PICK_BINS + 1];
flat out vec2 vPickCoord;
flat out vec4 vPickAxes;

vec2 pointUv(int i) {
    return (pickPoints[i] - vPickCoord) * mat2(vPickAxes);
}

// A tiny near plane can round distant centers to the far plane in clip space.
bool outsideDepth(vec3 viewCenter, vec4 clipCenter) {
    return -viewCenter.z <= near || -viewCenter.z >= far;
}

#define GSL_CROP
bool outsideCrop(vec4 clipCenter, vec3 scales, float supportRadius) {
    if (pickCrop.x <= 1.0 && pickCrop.y <= 1.0) return false;
    vec2 cropped = clipCenter.xy * pickCrop.xy + clipCenter.w * pickCrop.zw;
    vec2 gap = (abs(cropped) - clipCenter.w) * pickBounds.xy;
    vec3 size = abs(scales);
    float largest = max(max(size.x, size.y), size.z);
    float radius = supportRadius * (largest * pickBounds.z + clipCenter.w * pickBounds.w);
    return max(gap.x, gap.y) > radius;
}

void main() {
    #ifdef GSL_PICK_SINGLE
    gl_Position = vec4(position.x, -0.5, 0.0, 1.0);
    #else
    gl_Position = vec4(-9.0 * float(pickPointCount), -position.x, 0.0, 1.0);
    #endif
    if (position.z < 0.0) return;

    uint index = uint(gl_InstanceID) * uint(SPLATS_PER_INSTANCE) + uint(position.z);
    if (index >= splatCount) return;

    uint splatIndex = pickBase + index;
    #include <splatProjection>

    #ifdef USE_REVERSED_DEPTH_BUFFER
    vPickDepth = clipCenter.z / clipCenter.w;
    #endif
    vPickId = splatIndex + 1u;
    vSplat = uvec4(floatBitsToUint(-viewCenter.z), packHalf2x16(vec2(0.0, kernelPower)),
        floatBitsToUint(alpha), floatBitsToUint(supportRadiusSquared));
    if (scale1 <= 0.0 || scale2 <= 0.0) return;
    vPickCoord = 0.5 * renderSize * clipCenter.xy / clipCenter.w;
    vPickAxes = vec4(eigenVec1 / scale1, eigenVec2 / scale2) * (supportRadius * focalAdjustment);

    #ifdef GSL_PICK_SINGLE
    vPickCoord = pointUv(0);
    if (dot(vPickCoord, vPickCoord) <= supportRadiusSquared) gl_Position.y = 0.5;
    #else
    // The triangle spans the trial strips of the first through last covered points.
    int first = pickPointCount, end = 0;
    float binCenter = dot(vPickCoord, pickAxis.xy) + pickAxis.z;
    float radius = (scale1 / focalAdjustment + 0.5) * pickAxis.w;
    int start = pickBins[clamp(int(binCenter - radius), 0, GSL_PICK_BINS)];
    int stop = pickBins[clamp(int(binCenter + radius + 1.0), 0, GSL_PICK_BINS)];
    for (int i = start; i < stop; i++) {
        vec2 uv = pointUv(i);
        if (dot(uv, uv) <= supportRadiusSquared) {
            first = min(first, i);
            end = i + 1;
        }
    }
    if (end == 0) return;
    // At x = 0 the edges cross exactly at first and end. The distant base
    // keeps each edge within a quarter row across the trial columns.
    float rows = float(end - first);
    float rowCenter = float(first + end) / float(pickPointCount) - 1.0;
    gl_Position = vec4(3.0 * rows, rowCenter, 0.0, 1.0 - rows / (3.0 * float(pickPointCount)));
    #endif
}
