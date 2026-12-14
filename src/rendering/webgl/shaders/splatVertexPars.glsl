precision highp float;
precision highp int;
precision highp usampler2D;
precision highp usampler2DArray;

#define varying out
uniform mat4 projectionMatrix;
uniform bool isOrthographic;
in vec3 position;

#include <splatDefines>

flat out uvec4 vSplat;
out vec2 vSplatUv;

uniform vec2 renderSize;
uniform vec4 renderToViewQuat;
uniform vec3 renderToViewPos;
// Uniform scale of the render-to-view transform (1.0 unless the camera is scaled)
uniform float renderToViewScale;
uniform float maxStdDev;
uniform float minPixelRadius;
uniform float minAlpha;
uniform float blurAmount;
uniform vec2 depthOfField;
uniform float preBlurAmount;
uniform float clipXY;
uniform float focalAdjustment;
uniform uint splatCount;
uniform uvec4 splatLayout;

uniform usampler2DArray splats;
uniform usampler2DArray splats2;

float gaussianSupportRadius(float alpha, float maximumRadius) {
    if (minAlpha <= 0.0) return maximumRadius;
    float radiusSquared = 2.0 * log(alpha / minAlpha);
    return min(maximumRadius, sqrt(max(0.0, radiusSquared)));
}

float wideSupportRadius(float alpha, float power, float maximumRadius) {
    if (minAlpha <= 0.0) return maximumRadius;
    // 1 - (1 - x)^power <= power * x for power >= 1. Only remove
    // coverage that cannot reach minAlpha, without inverting pow near 1.
    float radiusSquared = 2.0 * log(alpha * power / minAlpha);
    return min(maximumRadius, sqrt(max(0.0, radiusSquared)));
}

// A wide kernel can still be above minAlpha where its support ends. Return
// the edge fade: the amount the fragment stage subtracts so the kernel,
// rescaled about its peak, reaches minAlpha there instead. A Gaussian's fade
// follows from its alpha alone; see the edgeFade uniform.
float wideEdgeFade(float alpha, float power, float radiusSquared) {
    float edgeKernel = 1.0 - pow(1.0 - exp(-0.5 * radiusSquared), power);
    // A kernel still flat at its edge cannot fade; bound the slope instead.
    return max(0.0, alpha * edgeKernel - minAlpha)
        / max(1.0 - edgeKernel, 0.001);
}
