    uint row = splatIndex >> splatLayout.w;
    uint layer = splatLayout.z > 1u ? row / splatLayout.y : 0u;
    ivec3 texCoord = ivec3(splatIndex & (splatLayout.x - 1u), row - layer * splatLayout.y, layer);
    uvec4 splat1 = texelFetch(splats, texCoord, 0);
    vec2 alphaShapeAmount = decodeAccumulatorAlphaShape(splat1);
    float alpha = alphaShapeAmount.x;
    if (alpha <= 0.0 || alpha < minAlpha) return;
    vec3 center = decodeAccumulatorCenter(splat1);
    // Compute the view space center of the splat
    vec3 viewCenter = renderToViewScale * quatVec(renderToViewQuat, center) + renderToViewPos;

    vec4 clipCenter = projectionMatrix * vec4(viewCenter, 1.0);
    if (outsideDepth(viewCenter, clipCenter)) return;

    // Discard splats more than clipXY times outside the XY frustum
    float clip = clipXY * clipCenter.w;
    if (abs(clipCenter.x) > clip || abs(clipCenter.y) > clip) {
        return;
    }

    vec3 scales = exp(decodeAccumulatorLnScales(splat1));
    if (all(equal(scales, vec3(0.0)))) {
        return;
    }

    // Decode the shape amount independently from mesh/SDF opacity, which
    // remains in the main splat's alpha.
    float kernelShape = 1.0 + 4.0 * alphaShapeAmount.y;
    // Zero marks the ordinary Gaussian path; wider kernels reuse this power
    // for every covered fragment.
    float kernelPower = 0.0;
    if (kernelShape > 1.0) {
        kernelPower = exp(
            (kernelShape * kernelShape - 1.0) / 2.718281828459045
        );
    }

    // Expand wider shape kernels until alpha is nearly zero before clipping.
    float maximumSupportRadius = maxStdDev
        + 0.7 * max(kernelShape - 1.0, 0.0);
    float supportRadius = maximumSupportRadius;

    scales *= renderToViewScale;

    #ifdef GSL_CROP
    if (outsideCrop(clipCenter, scales, maximumSupportRadius)) return;
    #endif

    // Picking can reject the cropped-out splats before this second fetch.
    uvec2 splat2 = texelFetch(splats2, texCoord, 0).xy;
    vec4 quaternion = decodeQuatSmallestThree32(splat2.y);
    vec4 viewQuaternion = quatQuat(renderToViewQuat, quaternion);

    // Compute the scaled rotation basis of the splat.
    mat3 RS = scaleQuaternionToMatrix(scales, viewQuaternion);

    // Compute the two relevant columns of the projection Jacobian.
    vec2 scaledRenderSize = renderSize * focalAdjustment;
    vec2 focal = 0.5 * scaledRenderSize * vec2(projectionMatrix[0][0], projectionMatrix[1][1]);

    vec3 j0;
    vec3 j1;
    if (isOrthographic) {
        j0 = vec3(focal.x, 0.0, 0.0);
        j1 = vec3(0.0, focal.y, 0.0);
    } else {
        float invZ = 1.0 / viewCenter.z;
        vec2 J1 = focal * invZ;
        vec2 J2 = -(J1 * viewCenter.xy) * invZ;
        j0 = vec3(J1.x, 0.0, J2.x);
        j1 = vec3(0.0, J1.y, J2.y);
    }

    // Project only the 2D covariance entries that are consumed below:
    // j^T * RS * RS^T * j = dot(RS^T * j, RS^T * j).
    vec3 p0 = transpose(RS) * j0;
    vec3 p1 = transpose(RS) * j1;
    float a = dot(p0, p0);
    float b = dot(p0, p1);
    float d = dot(p1, p1);

    // Blur amounts are variances at a 1080-pixel viewport height.
    float blurScale = renderSize.y * (1.0 / 1080.0);
    float blurVarianceScale = blurScale * blurScale;
    float preBlurVariance = preBlurAmount * blurVarianceScale;
    a += preBlurVariance;
    d += preBlurVariance;

    float detOrig = a * d - b * b;
    vec2 variance = vec2(blurAmount * blurVarianceScale);
    if (depthOfField.y > 0.0 && !isOrthographic) {
        float focus = depthOfField.x * renderToViewScale;
        vec2 sigma = vec2(j0.x, j1.y) * (depthOfField.y * (viewCenter.z + focus));
        variance += sigma * sigma;
    }
    a += variance.x;
    d += variance.y;
    float det = a * d - b * b;
    if (det <= 0.0) return;

    // Compensate opacity for the larger projected area.
    float blurAdjust = sqrt(max(0.0, detOrig / det));
    alpha *= blurAdjust;
    if (!(alpha > 0.0) || alpha < minAlpha) {
        return;
    }

    // Only cover fragments that can reach minAlpha for either kernel.
    if (kernelPower == 0.0) {
        supportRadius = gaussianSupportRadius(alpha, supportRadius);
    } else {
        supportRadius = wideSupportRadius(alpha, kernelPower, supportRadius);
    }

    // Compute the eigenvalues of the 2D covariance matrix.
    float eigenAvg = 0.5 * (a + d);
    float halfDiagDiff = 0.5 * (a - d);
    float eigenDelta = length(vec2(halfDiagDiff, b));
    float eigen1 = eigenAvg + eigenDelta;
    // Recover the minor axis without subtracting nearly equal eigenvalues.
    float eigen2 = det / eigen1;

    // Limit support to the viewport's short side, then shrink both the quad
    // and its UV extent by the same ratio to preserve the Gaussian profile.
    float maxProjectedRadius = min(renderSize.x, renderSize.y) * focalAdjustment;
    float scale1 = min(maxProjectedRadius, maximumSupportRadius * sqrt(eigen1));
    float scale2 = min(maxProjectedRadius, maximumSupportRadius * sqrt(eigen2));
    float supportScale = (maximumSupportRadius > 0.0)
        ? supportRadius / maximumSupportRadius
        : 0.0;
    // Projected radii use scaledRenderSize; convert the screen-pixel cutoff too.
    float minProjectedRadius = minPixelRadius * focalAdjustment;
    if (scale1 * supportScale < minProjectedRadius && scale2 * supportScale < minProjectedRadius) {
        return;
    }

    // Only surviving splats need an oriented covariance basis.
    // Choose the equivalent direction that avoids cancellation near either axis.
    vec2 eigenVec1Unnorm = (halfDiagDiff >= 0.0)
        ? vec2(eigenDelta + halfDiagDiff, b)
        : vec2(b, eigenDelta - halfDiagDiff);
    float eigenVec1Len2 = dot(eigenVec1Unnorm, eigenVec1Unnorm);
    // An isotropic covariance has no preferred direction.
    vec2 eigenVec1 = (eigenVec1Len2 > 0.0)
        ? eigenVec1Unnorm * inversesqrt(eigenVec1Len2)
        : vec2(1.0, 0.0);
    vec2 eigenVec2 = vec2(eigenVec1.y, -eigenVec1.x);

    float supportRadiusSquared = supportRadius * supportRadius;
    if (kernelPower != 0.0) {
        // A wide kernel carries its edge fade in the low half of its squared
        // radius. Round that radius down to its high half first, with room
        // for the fade, so the support never grows. Only kernels that passed
        // the size cutoff pay for this.
        uint highHalf = floatBitsToUint(supportRadiusSquared * 0.996)
            & 0xffff0000u;
        float edgeFade = wideEdgeFade(
            alpha, kernelPower, uintBitsToFloat(highHalf)
        );
        supportRadiusSquared = uintBitsToFloat(
            highHalf | packHalf2x16(vec2(edgeFade, 0.0))
        );
        supportRadius = sqrt(supportRadiusSquared);
        supportScale = (maximumSupportRadius > 0.0)
            ? supportRadius / maximumSupportRadius
            : 0.0;
    }
    vSplatUv = position.xy * supportRadius;
    scale1 *= supportScale;
    scale2 *= supportScale;

    vec2 pixelOffset = position.x * eigenVec1 * scale1 + position.y * eigenVec2 * scale2;
    vec2 ndc = clipCenter.xy / clipCenter.w + (2.0 / scaledRenderSize) * pixelOffset;
