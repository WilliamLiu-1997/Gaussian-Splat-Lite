precision highp float;
precision highp int;

uniform vec2 edgeFade;
uniform float minAlpha;
flat in uvec4 vSplat;
in vec2 vSplatUv;

vec2 splatKernel(float z2) {
    vec2 blueKernelPower = unpackHalf2x16(vSplat.y);
    float kernelPower = blueKernelPower.y;
    float kernelAlpha = exp(-0.5 * z2);
    float alpha = uintBitsToFloat(vSplat.z);
    #if defined(PREMULTIPLIED_ALPHA) && !GSL_STOCHASTIC
    alpha = abs(alpha);
    #endif
    // A kernel still above minAlpha where its support ends fades to minAlpha
    // there: it is rescaled about its peak. A Gaussian's fade follows from
    // its alpha; a wide kernel carries its own in the low half of its squared
    // radius.
    float fade;
    if (kernelPower != 0.0) {
        kernelAlpha = 1.0 - pow(1.0 - kernelAlpha, kernelPower);
        fade = unpackHalf2x16(vSplat.w).x;
    } else {
        fade = max(alpha * edgeFade.x - edgeFade.y, 0.0);
    }
    alpha = (alpha + fade) * kernelAlpha - fade;
    return vec2(blueKernelPower.x, alpha);
}

vec2 splatCoverage(vec2 uv) {
    float z2 = dot(uv, uv);
    vec2 blueAlpha = splatKernel(z2);
    if (any(bvec2(z2 > uintBitsToFloat(vSplat.w), blueAlpha.y < minAlpha))) discard;
    return blueAlpha;
}
