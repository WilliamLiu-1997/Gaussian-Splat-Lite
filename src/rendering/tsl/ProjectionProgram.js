import { E, N, quatQuat, quatVec, uniformBinding } from "./shaderUtils.js";

const scaleQuaternionToMatrix = N.Fn(([scale, quaternion]) => {
  const x = quaternion.x;
  const y = quaternion.y;
  const z = quaternion.z;
  const w = quaternion.w;
  return N.mat3(
    N.vec3(
      scale.x.mul(N.float(1).sub(y.mul(y).add(z.mul(z)).mul(2))),
      scale.x.mul(x.mul(y).add(w.mul(z)).mul(2)),
      scale.x.mul(x.mul(z).sub(w.mul(y)).mul(2)),
    ),
    N.vec3(
      scale.y.mul(x.mul(y).sub(w.mul(z)).mul(2)),
      scale.y.mul(N.float(1).sub(x.mul(x).add(z.mul(z)).mul(2))),
      scale.y.mul(y.mul(z).add(w.mul(x)).mul(2)),
    ),
    N.vec3(
      scale.z.mul(x.mul(z).add(w.mul(y)).mul(2)),
      scale.z.mul(y.mul(z).sub(w.mul(x)).mul(2)),
      scale.z.mul(N.float(1).sub(x.mul(x).add(y.mul(y)).mul(2))),
    ),
  );
}).setLayout({
  name: "gslScaleQuaternionToMatrix",
  type: "mat3",
  inputs: [
    { name: "scale", type: "vec3" },
    { name: "quaternion", type: "vec4" },
  ],
});
const gaussianSupportRadius = N.Fn(([alpha, maximumRadius, minimumAlpha]) => {
  const radius = maximumRadius.toVar();
  N.If(minimumAlpha.greaterThan(0), () => {
    radius.assign(
      maximumRadius.min(alpha.div(minimumAlpha).log().mul(2).max(0).sqrt()),
    );
  });
  return radius;
}).setLayout({
  name: "gslGaussianSupportRadius",
  type: "float",
  inputs: [
    { name: "alpha", type: "float" },
    { name: "maximumRadius", type: "float" },
    { name: "minimumAlpha", type: "float" },
  ],
});
const wideSupportRadius = N.Fn(
  ([alpha, power, maximumRadius, minimumAlpha]) => {
    const radius = maximumRadius.toVar();
    N.If(minimumAlpha.greaterThan(0), () => {
      // 1 - (1 - x)^power <= power * x for power >= 1.
      radius.assign(
        maximumRadius.min(
          alpha.mul(power).div(minimumAlpha).log().mul(2).max(0).sqrt(),
        ),
      );
    });
    return radius;
  },
).setLayout({
  name: "gslWideSupportRadius",
  type: "float",
  inputs: [
    { name: "alpha", type: "float" },
    { name: "power", type: "float" },
    { name: "maximumRadius", type: "float" },
    { name: "minimumAlpha", type: "float" },
  ],
});
// A wide kernel can still be above minAlpha where its support ends. Returns
// the edge fade: the amount the fragment stage subtracts so the kernel,
// rescaled about its peak, reaches minAlpha there instead. A Gaussian's fade
// follows from its alpha alone; see the edgeFade uniform.
// A wide kernel's support reaches this much further per unit of kernel shape
// above one; kernel shapes span one to five.
export const WIDE_SUPPORT_GROWTH = 0.7;
export const wideEdgeFade = N.Fn(
  ([alpha, power, radiusSquared, minimumAlpha]) => {
    const edgeKernel = N.float(1)
      .sub(N.float(1).sub(radiusSquared.mul(-0.5).exp()).pow(power))
      .toVar();
    // A kernel still flat at its edge cannot fade; bound the slope instead.
    return alpha
      .mul(edgeKernel)
      .sub(minimumAlpha)
      .max(0)
      .div(N.float(1).sub(edgeKernel).max(0.001));
  },
).setLayout({
  name: "gslWideEdgeFade",
  type: "float",
  inputs: [
    { name: "alpha", type: "float" },
    { name: "power", type: "float" },
    { name: "radiusSquared", type: "float" },
    { name: "minimumAlpha", type: "float" },
  ],
});
/** Shared projection for vertex and compute paths. Call inside a TSL Fn. */
export function createProjectionProgram(uniforms, { intersects } = {}) {
  const maxStdDev = uniformBinding(uniforms, "maxStdDev", "float");
  const minPixelRadius = uniformBinding(uniforms, "minPixelRadius", "float");
  const minAlpha = uniformBinding(uniforms, "minAlpha", "float");
  const preBlurAmount = uniformBinding(uniforms, "preBlurAmount", "float");
  const blurAmount = uniformBinding(uniforms, "blurAmount", "float");
  const depthOfField = uniformBinding(uniforms, "depthOfField", "vec2");
  const clipXY = uniformBinding(uniforms, "clipXY", "float");
  const focalAdjustment = uniformBinding(uniforms, "focalAdjustment", "float");

  const visibleAlpha = (alpha) =>
    alpha.greaterThanEqual(minAlpha).and(alpha.greaterThan(0));

  /** View and clip position of a center, and whether the frustum keeps it. */
  const projectCenter = (view, center, enabled) => {
    const {
      projectionMatrix,
      renderToViewQuat,
      renderToViewScale,
      renderToViewPos,
      near,
      far,
    } = view;
    const viewCenter = quatVec(renderToViewQuat, center)
      .mul(renderToViewScale)
      .add(renderToViewPos)
      .toVar();
    const clipCenter = N.vec4(0).toVar();
    const visible = N.bool(false).toVar();
    const depthVisible = viewCenter.z
      .lessThan(near.negate())
      .and(viewCenter.z.greaterThan(far.negate()));
    N.If(enabled ? enabled.and(depthVisible) : depthVisible, () => {
      clipCenter.assign(projectionMatrix.mul(N.vec4(viewCenter, 1)));
      const clip = clipCenter.w.mul(clipXY);
      visible.assign(
        clipCenter.x
          .abs()
          .lessThanEqual(clip)
          .and(clipCenter.y.abs().lessThanEqual(clip)),
      );
    });
    return { viewCenter, clipCenter, visible };
  };

  // The two eyes share the source shape. Blur adjusts opacity per eye.
  const prepareShape = ({ lnScales, quaternion }, alpha, shapeAmount) => {
    const kernelShape = shapeAmount.min(1).mul(4).add(1).toVar();
    const kernelPower = N.float(0).toVar();
    N.If(kernelShape.greaterThan(1), () => {
      kernelPower.assign(kernelShape.mul(kernelShape).sub(1).div(E).exp());
    });
    return {
      alpha,
      quaternion,
      kernelPower,
      scales: lnScales.exp().toVar(),
      maximumSupportRadius: maxStdDev
        .add(kernelShape.sub(1).max(0).mul(WIDE_SUPPORT_GROWTH))
        .toVar(),
    };
  };

  const projectShape = (view, { viewCenter, clipCenter }, shape, emit) => {
    const {
      projectionMatrix,
      renderToViewQuat,
      renderToViewScale,
      renderSize,
    } = view;
    const { maximumSupportRadius, kernelPower } = shape;
    const scales = shape.scales.mul(renderToViewScale).toVar();
    let visible = N.all(scales.equal(N.vec3(0))).not();
    if (intersects)
      visible = visible.and(
        intersects(clipCenter, scales, maximumSupportRadius),
      );

    N.If(visible, () => {
      const alpha = shape.alpha.toVar();
      const supportRadius = maximumSupportRadius.toVar();
      const viewQuaternion = quatQuat(renderToViewQuat, shape.quaternion);
      const rotationScale = scaleQuaternionToMatrix(scales, viewQuaternion);
      const scaledRenderSize = renderSize.mul(focalAdjustment).toVar();
      const focal = scaledRenderSize
        .mul(0.5)
        .mul(
          N.vec2(
            projectionMatrix.element(0).element(0),
            projectionMatrix.element(1).element(1),
          ),
        );
      const j0 = N.vec3(0).toVar();
      const j1 = N.vec3(0).toVar();
      const isOrthographic = projectionMatrix.element(2).element(3).equal(0);
      N.If(isOrthographic, () => {
        j0.assign(N.vec3(focal.x, 0, 0));
        j1.assign(N.vec3(0, focal.y, 0));
      }).Else(() => {
        const invZ = N.float(1).div(viewCenter.z);
        const firstJacobian = focal.mul(invZ);
        const secondJacobian = firstJacobian
          .mul(viewCenter.xy)
          .mul(invZ)
          .negate();
        j0.assign(N.vec3(firstJacobian.x, 0, secondJacobian.x));
        j1.assign(N.vec3(0, firstJacobian.y, secondJacobian.y));
      });
      const transposed = rotationScale.transpose();
      const p0 = transposed.mul(j0);
      const p1 = transposed.mul(j1);
      // Blur amounts are variances at a 1080-pixel viewport height.
      const blurScale = renderSize.y.mul(1 / 1080).toVar();
      const blurVarianceScale = blurScale.mul(blurScale).toVar();
      const preBlurVariance = preBlurAmount.mul(blurVarianceScale).toVar();
      const a = p0.dot(p0).add(preBlurVariance).toVar();
      const b = p0.dot(p1);
      const d = p1.dot(p1).add(preBlurVariance).toVar();
      const detOrig = a.mul(d).sub(b.mul(b)).toVar();
      const det = detOrig.toVar();
      const defocus = depthOfField.y.greaterThan(0).and(isOrthographic.not());
      N.If(blurAmount.equal(0).and(defocus.not()), () => {
        // No opacity compensation is needed, but reject degenerate covariance.
        N.If(detOrig.greaterThan(0).not(), () => {
          alpha.assign(0);
        });
      }).Else(() => {
        const variance = N.vec2(blurAmount.mul(blurVarianceScale)).toVar();
        N.If(defocus, () => {
          const focus = depthOfField.x.mul(renderToViewScale);
          const sigma = N.vec2(j0.x, j1.y).mul(
            depthOfField.y.mul(viewCenter.z.add(focus)),
          );
          variance.addAssign(sigma.mul(sigma));
        });
        a.addAssign(variance.x);
        d.addAssign(variance.y);
        det.assign(a.mul(d).sub(b.mul(b)));
        N.If(det.greaterThan(0), () => {
          alpha.mulAssign(detOrig.div(det).max(0).sqrt());
        }).Else(() => {
          alpha.assign(0);
        });
      });
      N.If(visibleAlpha(alpha), () => {
        N.If(kernelPower.equal(0), () => {
          supportRadius.assign(
            gaussianSupportRadius(alpha, supportRadius, minAlpha),
          );
        }).Else(() => {
          supportRadius.assign(
            wideSupportRadius(alpha, kernelPower, supportRadius, minAlpha),
          );
        });
        const eigenAverage = a.add(d).mul(0.5).toVar();
        const halfDiagDiff = a.sub(d).mul(0.5).toVar();
        const eigenDelta = N.vec2(halfDiagDiff, b).length().toVar();
        const eigen1 = eigenAverage.add(eigenDelta).toVar();
        // Recover the minor axis without subtracting nearly equal eigenvalues.
        const eigen2 = det.div(eigen1).toVar();
        const supportScale = N.select(
          maximumSupportRadius.greaterThan(0),
          supportRadius.div(maximumSupportRadius),
          0,
        ).toVar();
        const maxProjectedRadius = renderSize.x
          .min(renderSize.y)
          .mul(focalAdjustment);
        const fullScale1 = maxProjectedRadius.min(
          maximumSupportRadius.mul(eigen1.sqrt()),
        );
        const fullScale2 = maxProjectedRadius.min(
          maximumSupportRadius.mul(eigen2.sqrt()),
        );
        // Match the internal projection scale to keep the cutoff in screen pixels.
        const minProjectedRadius = minPixelRadius.mul(focalAdjustment);
        N.If(
          fullScale1
            .mul(supportScale)
            .greaterThanEqual(minProjectedRadius)
            .or(
              fullScale2.mul(supportScale).greaterThanEqual(minProjectedRadius),
            ),
          () => {
            // Only surviving splats need an oriented covariance basis.
            const eigenVector1Unnorm = N.select(
              halfDiagDiff.greaterThanEqual(0),
              N.vec2(eigenDelta.add(halfDiagDiff), b),
              N.vec2(b, eigenDelta.sub(halfDiagDiff)),
            ).toVar();
            const eigenVector1Len2 = eigenVector1Unnorm
              .dot(eigenVector1Unnorm)
              .toVar();
            // An isotropic covariance has no preferred direction.
            const eigenVector1 = N.vec2(1, 0).toVar();
            N.If(eigenVector1Len2.greaterThan(0), () => {
              eigenVector1.assign(
                eigenVector1Unnorm.mul(eigenVector1Len2.inverseSqrt()),
              );
            });
            const eigenVector2 = N.vec2(
              eigenVector1.y,
              eigenVector1.x.negate(),
            );
            const scale1 = fullScale1.mul(supportScale);
            const scale2 = fullScale2.mul(supportScale);
            emit({
              viewDepth: viewCenter.z.negate(),
              axis1: eigenVector1.mul(scale1).mul(2).div(scaledRenderSize),
              axis2: eigenVector2.mul(scale2).mul(2).div(scaledRenderSize),
              alpha,
              supportRadius,
            });
          },
        );
      });
    });
  };

  const project = (view, source) => {
    const projected = {
      valid: N.bool(false).toVar(),
      clipCenter: N.vec4(0, 0, 2, 1).toVar(),
      viewDepth: N.float(0).toVar(),
      axis1: N.vec2(0).toVar(),
      axis2: N.vec2(0).toVar(),
      rgba: N.vec4(0).toVar(),
      supportRadius: N.float(0).toVar(),
      kernelPower: N.float(0).toVar(),
    };
    const alpha = source.alphaShape.x.toVar();
    N.If(visibleAlpha(alpha), () => {
      const center = projectCenter(view, source.center);
      N.If(center.visible, () => {
        const shape = prepareShape(source, alpha, source.alphaShape.y);
        projectShape(view, center, shape, (result) => {
          projected.clipCenter.assign(center.clipCenter);
          projected.viewDepth.assign(result.viewDepth);
          projected.axis1.assign(result.axis1);
          projected.axis2.assign(result.axis2);
          projected.rgba.assign(N.vec4(source.rgb.max(0), result.alpha));
          projected.supportRadius.assign(result.supportRadius);
          projected.kernelPower.assign(shape.kernelPower);
          projected.valid.assign(true);
        });
      });
    });
    return projected;
  };

  return {
    project,
    projectCenter,
    projectShape,
    prepareShape,
    visibleAlpha,
    maxStdDev,
    minAlpha,
    clipXY,
    focalAdjustment,
  };
}
