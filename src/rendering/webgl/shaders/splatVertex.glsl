#include <splatVertexPars>

uniform bool encodeLinear;
uniform uint additiveMask;
uniform usampler2D ordering;
#if GSL_STOCHASTIC
// Noise atlas offset: x in bits 0-4, y in 5-9, temporal slice in 10-14.
flat out uint vStochasticOffset;
uniform uint stochasticSample;
uniform vec2 viewportOrigin;
uniform usampler2DArray stochasticSeeds;
#endif

// Required by logdepthbuf_pars_vertex (normally defined in three.js #include <common>)
bool isPerspectiveMatrix( mat4 m ) {
    return m[ 2 ][ 3 ] == -1.0;
}

#include <logdepthbuf_pars_vertex>

bool outsideDepth(vec3 viewCenter, vec4 clipCenter) {
    return (isPerspectiveMatrix(projectionMatrix) && viewCenter.z >= 0.0)
        || abs(clipCenter.z) >= clipCenter.w;
}

void main() {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);

    uint index = uint(gl_InstanceID) * uint(SPLATS_PER_INSTANCE) + uint(position.z);
    if (index >= splatCount) return;

    ivec2 orderingCoord = ivec2(int((index >> 2u) & 4095u), int(index >> 14u));
    uint splatIndex = texelFetch(ordering, orderingCoord, 0)[index & 3u];
    if (splatIndex == 0xffffffffu) return;
    #include <splatProjection>

    #if GSL_STOCHASTIC
    // Only the low 15 bits of the packed depth feed the atlas offset.
    // Keep XY fixed so consecutive samples follow the same STBN time sequence.
    // Independent per-Splat XYZ offsets decorrelate overlapping coverage tests.
    uint hash = texelFetch(stochasticSeeds, texCoord, 0).r;
    uvec2 offset = uvec2(hash, hash >> 5u) - uvec2(viewportOrigin);
    uint phase = ((hash >> 10u) + stochasticSample) & 31u;
    vStochasticOffset = (offset.x & 31u) | ((offset.y & 31u) << 5u) | (phase << 10u);
    #endif

    // RGB is constant across the quad, so convert before rasterization.
    vec3 rgb = max(decodeAccumulatorRgb(splat1, splat2), vec3(0.0));
    if (encodeLinear) {
        rgb = srgbToLinear(rgb);
    }
    uint alphaBits = floatBitsToUint(alpha);
    #if !GSL_STOCHASTIC && defined(PREMULTIPLIED_ALPHA)
    // Only a sorted draw with normal blending can use the alpha sign bit.
    alphaBits |= (splat1.w << 10u) & additiveMask;
    #endif
    rgb = min(rgb, vec3(65504.0));
    vSplat = uvec4(
        packHalf2x16(rgb.rg),
        packHalf2x16(vec2(rgb.b, kernelPower)),
        alphaBits,
        floatBitsToUint(supportRadiusSquared)
    );

    gl_Position = vec4(ndc * clipCenter.w, clipCenter.zw);
    #include <logdepthbuf_vertex>
}
