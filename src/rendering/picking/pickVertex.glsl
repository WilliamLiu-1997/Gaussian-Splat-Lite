#include <splatVertexPars>

flat out uint vPickId;
uniform vec4 pickCrop;
uniform vec4 pickBounds;
uniform float pickAlpha;
uniform float near;
uniform float far;
uniform uint pickBase;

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
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);

    uint index = uint(gl_InstanceID) * uint(SPLATS_PER_INSTANCE) + uint(position.z);
    if (index >= splatCount) return;

    uint splatIndex = pickBase + index;
    float minPeakAlpha = pickAlpha;
    #include <splatProjection>

    vPickId = splatIndex + 1u;
    vSplat = uvec4(floatBitsToUint(-viewCenter.z), packHalf2x16(vec2(0.0, kernelPower)),
        floatBitsToUint(alpha), floatBitsToUint(supportRadiusSquared));
    ndc = ndc * pickCrop.xy + pickCrop.zw;
    gl_Position = vec4(ndc * clipCenter.w, clipCenter.zw);
}
