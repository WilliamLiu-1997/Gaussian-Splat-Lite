#include <splatCoverage>

#define varying in
out vec4 fragColor;
#if GSL_STOCHASTIC
uniform highp usampler2D stochasticNoise;
// Noise tile offset: x in bits 0-4, y from bit 5.
flat in uint vStochasticOffset;

float stochasticValue(uint noise) {
    return (float(noise) + 0.5) / 32768.0;
}
#endif

#include <logdepthbuf_pars_fragment>

void main() {
    #if GSL_STOCHASTIC && !defined(GSL_COVERAGE_SAMPLES)
    float z2 = dot(vSplatUv, vSplatUv);
    vec2 blueAlpha = splatKernel(z2);
    #else
    vec2 blueAlpha = splatCoverage(vSplatUv);
    #endif

    #if GSL_STOCHASTIC
    // Match TSL: quadratic block offsets break short spatial repetitions
    // without changing the STBN time sequence.
    uvec2 offset = uvec2(vStochasticOffset, vStochasticOffset >> 5u) & uvec2(31u);
    uvec2 pixel = uvec2(gl_FragCoord.xy) + offset;
    uvec2 tile = pixel >> 5u;
    uvec2 shift = ((tile + 1u) * (tile + 2u * tile.yx)) >> 1u;
    ivec2 coord = ivec2((pixel + shift) & uvec2(31u));
    coord.y += int(vStochasticOffset >> 10u) * 32;
    uint noise = texelFetch(stochasticNoise, coord, 0).r;

    #ifdef GSL_COVERAGE_SAMPLES
    // Matches the four stratified decisions in tsl/stochasticCoverage.js.
    float randomValue = stochasticValue(noise);
    int mask = 0;
    for (int sampleIndex = 0; sampleIndex < 4; sampleIndex++) {
        if (fract(randomValue + float(sampleIndex) * 0.25) < blueAlpha.y) mask |= 1 << sampleIndex;
    }
    if (mask == 0) discard;
    gl_SampleMask[0] = mask;
    #else
    // Keep noise conversion in the last condition so it can short-circuit.
    if (z2 > uintBitsToFloat(vSplat.w) || blueAlpha.y < minAlpha ||
        stochasticValue(noise) >= blueAlpha.y) discard;
    #endif
    #endif

    // Decode color only after the fragment survives coverage tests.
    vec4 rgba = vec4(unpackHalf2x16(vSplat.x), blueAlpha);

    #if GSL_STOCHASTIC
        fragColor = vec4(rgba.rgb, 1.0);
    #elif defined(PREMULTIPLIED_ALPHA)
        bool additive = vSplat.z >= 0x80000000u;
        fragColor = vec4(rgba.rgb * rgba.a, additive ? 0.0 : rgba.a);
    #else
        fragColor = rgba;
    #endif

    #include <logdepthbuf_fragment>
}
