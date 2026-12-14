#include <splatCoverage>

#define varying in
uniform float minAlpha;
out vec4 fragColor;
#if GSL_STOCHASTIC
uniform highp usampler2D stochasticNoise;
// Noise tile offset: x in bits 0-4, y from bit 5.
flat in uint vStochasticOffset;
#endif

#include <logdepthbuf_pars_fragment>

void main() {
    vec2 blueAlpha = splatCoverage(minAlpha);
    float alpha = blueAlpha.y;

    #if GSL_STOCHASTIC
    // Match TSL: quadratic block offsets break short spatial repetitions
    // without changing the STBN time sequence.
    uvec2 offset = uvec2(vStochasticOffset, vStochasticOffset >> 5u) & uvec2(31u);
    uvec2 pixel = uvec2(gl_FragCoord.xy) + offset;
    uvec2 tile = pixel >> 5u;
    uvec2 shift = ((tile * (tile + 1u)) >> 1u) + tile.x * tile.y + tile.yx;
    ivec2 coord = ivec2((pixel + shift) & uvec2(31u));
    coord.y += int(vStochasticOffset >> 10u) * 32;
    float randomValue = (float(texelFetch(stochasticNoise, coord, 0).r) + 0.5) / 32768.0;
    #ifdef GSL_COVERAGE_SAMPLES
    // Matches the four stratified decisions in tsl/stochasticCoverage.js.
    int mask = 0;
    for (int sampleIndex = 0; sampleIndex < 4; sampleIndex++) {
        if (fract(randomValue + float(sampleIndex) * 0.25) < alpha) mask |= 1 << sampleIndex;
    }
    if (mask == 0) discard;
    gl_SampleMask[0] = mask;
    #else
    if (randomValue >= alpha) {
        discard;
    }
    #endif
    #endif

    // Decode color only after the fragment survives coverage tests.
    vec4 rgba = vec4(unpackHalf2x16(vSplat.x), blueAlpha);

    #if GSL_STOCHASTIC
        fragColor = vec4(rgba.rgb, 1.0);
    #elif defined(PREMULTIPLIED_ALPHA)
        fragColor = vec4(rgba.rgb * rgba.a, rgba.a);
    #else
        fragColor = rgba;
    #endif

    #include <logdepthbuf_fragment>
}
