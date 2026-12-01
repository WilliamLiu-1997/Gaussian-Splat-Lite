import { SPLAT_TEX_WIDTH, SPLAT_TEX_WIDTH_BITS } from "../../data/defines.js";
import { EDIT_BLIND } from "../../scene/SplatEdit.js";
import { BLIND_ACTIVE } from "../../scene/SplatEditBlindField.js";
import { nodeModifier } from "../SplatModifier.js";
import { createBlindSelection } from "./BlindSelection.js";
import {
  decodeQuatSmallestThree32,
  encodeQuatSmallestThree32,
} from "./quaternion.js";
import {
  E,
  N,
  decodeAlphaShape,
  decodeCenter,
  decodeLnScales,
  decodeRgba,
  load2D,
  loadArray,
  quatQuat,
  quatVec,
  splatTexCoord,
  textureBinding,
  uniformBinding,
} from "./shaderUtils.js";
// Finite sentinel for empty/unbounded SDFs. Runtime infinity arithmetic is not
// portable in WGSL, and smooth ALL shapes otherwise evaluate exp(inf - inf).
const SDF_DISTANCE_LIMIT = 1e20;
const sdfEditAmount = (distance, invSoftEdge) =>
  N.select(
    invSoftEdge.equal(0),
    N.select(distance.lessThan(0), 1, 0),
    distance.negate().mul(invSoftEdge).add(0.5).clamp(0, 1),
  );
const sdfRgbaMask = (flags) =>
  N.vec4(
    N.select(flags.bitAnd(0x10000).notEqual(N.uint(0)), 1, 0),
    N.select(flags.bitAnd(0x20000).notEqual(N.uint(0)), 1, 0),
    N.select(flags.bitAnd(0x40000).notEqual(N.uint(0)), 1, 0),
    N.select(flags.bitAnd(0x80000).notEqual(N.uint(0)), 1, 0),
  );
const sdfDistance = N.Fn(([shape, position, sizes]) => {
  const distance = N.float(SDF_DISTANCE_LIMIT).toVar();
  N.If(shape.equal(N.uint(0)), () => {
    distance.assign(-SDF_DISTANCE_LIMIT);
  })
    .ElseIf(shape.equal(N.uint(1)), () => {
      distance.assign(position.z);
    })
    .ElseIf(shape.equal(N.uint(2)), () => {
      distance.assign(position.length().sub(sizes.w));
    })
    .ElseIf(shape.equal(N.uint(3)), () => {
      const q = position.abs().sub(sizes.xyz);
      distance.assign(
        q
          .max(0)
          .length()
          .add(q.x.max(q.y.max(q.z)).min(0))
          .sub(sizes.w),
      );
    })
    .ElseIf(shape.equal(N.uint(4)), () => {
      N.If(sizes.w.lessThan(0), () => {
        const k0 = position.length();
        const k1 = position.mul(sizes.xyz).length();
        // The approximation divides by zero at the center; use the exact
        // signed distance there, the negative shortest radius.
        distance.assign(sizes.w);
        N.If(k1.greaterThan(0), () => {
          distance.assign(k0.mul(k0.sub(1)).div(k1));
        });
      });
    })
    .ElseIf(shape.equal(N.uint(5)), () => {
      const d = N.vec2(position.xz.length(), position.y).abs().sub(sizes.wy);
      distance.assign(d.x.max(d.y).min(0).add(d.max(0).length()));
    })
    .ElseIf(shape.equal(N.uint(6)), () => {
      const p = position.toVar();
      p.y.subAssign(p.y.clamp(sizes.y.negate(), sizes.y));
      distance.assign(p.length().sub(sizes.w));
    })
    .ElseIf(shape.equal(N.uint(7)), () => {
      const c = sizes.xy;
      const q = N.vec2(position.xy.length(), position.z.negate());
      const sign = N.select(q.x.mul(c.y).sub(q.y.mul(c.x)).lessThan(0), -1, 1);
      distance.assign(
        q
          .sub(c.mul(q.dot(c).max(0)))
          .length()
          .mul(sign),
      );
    });
  return distance;
}).setLayout({
  name: "gslSdfDistance",
  type: "float",
  inputs: [
    { name: "shape", type: "uint" },
    { name: "position", type: "vec3" },
    { name: "sizes", type: "vec4" },
  ],
});
const decodeShRgb = N.Fn(([encoded]) => {
  const biasedBase = encoded.shiftRight(27).bitAnd(0x1f);
  const divisor = N.uintBitsToFloat(biasedBase.add(112).shiftLeft(23)).div(255);
  const rgb = N.vec3(
    N.float(encoded.bitAnd(0xff)),
    N.float(encoded.shiftRight(8).bitAnd(0xff)),
    N.float(encoded.shiftRight(16).bitAnd(0xff)),
  )
    .mul(divisor)
    .toVar();
  return N.vec3(
    N.select(
      encoded.bitAnd(0x1000000).notEqual(N.uint(0)),
      rgb.x.negate(),
      rgb.x,
    ),
    N.select(
      encoded.bitAnd(0x2000000).notEqual(N.uint(0)),
      rgb.y.negate(),
      rgb.y,
    ),
    N.select(
      encoded.bitAnd(0x4000000).notEqual(N.uint(0)),
      rgb.z.negate(),
      rgb.z,
    ),
  );
}).setLayout({
  name: "gslDecodeShRgb",
  type: "vec3",
  inputs: [{ name: "encoded", type: "uint" }],
});
const decodeSemanticOpacity = N.Fn(([alpha, shapeAmount]) => {
  const result = alpha.toVar();
  N.If(shapeAmount.greaterThan(0), () => {
    const kernelShape = shapeAmount.min(1).mul(4).add(1);
    const kernelOpacity = kernelShape.mul(kernelShape).sub(1).div(E).exp();
    result.assign(alpha.mul(kernelOpacity));
  });
  return result;
}).setLayout({
  name: "gslDecodeSemanticOpacity",
  type: "float",
  inputs: [
    { name: "alpha", type: "float" },
    { name: "shapeAmount", type: "float" },
  ],
});
const encodeWideSemanticOpacity = N.Fn(([opacity]) => {
  return opacity.log().mul(E).add(1).sqrt().sub(1).mul(0.25).min(1);
}).setLayout({
  name: "gslEncodeWideSemanticOpacity",
  type: "float",
  inputs: [{ name: "opacity", type: "float" }],
});
const evaluateSH1 = N.Fn(([data, direction]) => {
  return decodeShRgb(data.x)
    .mul(direction.y.mul(-0.4886025))
    .add(decodeShRgb(data.y).mul(direction.z.mul(0.4886025)))
    .add(decodeShRgb(data.z).mul(direction.x.mul(-0.4886025)));
}).setLayout({
  name: "gslEvaluateSH1",
  type: "vec3",
  inputs: [
    { name: "data", type: "uvec4" },
    { name: "direction", type: "vec3" },
  ],
});
const evaluateSH2 = N.Fn(([previous, data, direction]) => {
  return decodeShRgb(previous)
    .mul(direction.x.mul(direction.y).mul(1.0925484))
    .add(decodeShRgb(data.x).mul(direction.y.mul(direction.z).mul(-1.0925484)))
    .add(
      decodeShRgb(data.y).mul(
        direction.z
          .mul(direction.z)
          .mul(2)
          .sub(direction.x.mul(direction.x))
          .sub(direction.y.mul(direction.y))
          .mul(0.3153915),
      ),
    )
    .add(decodeShRgb(data.z).mul(direction.x.mul(direction.z).mul(-1.0925484)))
    .add(
      decodeShRgb(data.w).mul(
        direction.x
          .mul(direction.x)
          .sub(direction.y.mul(direction.y))
          .mul(0.5462742),
      ),
    );
}).setLayout({
  name: "gslEvaluateSH2",
  type: "vec3",
  inputs: [
    { name: "previous", type: "uint" },
    { name: "data", type: "uvec4" },
    { name: "direction", type: "vec3" },
  ],
});
const evaluateSH3 = N.Fn(([first, second, direction]) => {
  const xx = direction.x.mul(direction.x);
  const yy = direction.y.mul(direction.y);
  const zz = direction.z.mul(direction.z);
  return decodeShRgb(first.x)
    .mul(direction.y.mul(xx.mul(3).sub(yy)).mul(-0.5900436))
    .add(
      decodeShRgb(first.y).mul(
        direction.x.mul(direction.y).mul(direction.z).mul(2.8906114),
      ),
    )
    .add(
      decodeShRgb(first.z).mul(
        direction.y.mul(zz.mul(4).sub(xx).sub(yy)).mul(-0.4570458),
      ),
    )
    .add(
      decodeShRgb(first.w).mul(
        direction.z.mul(zz.mul(2).sub(xx.mul(3)).sub(yy.mul(3))).mul(0.3731763),
      ),
    )
    .add(
      decodeShRgb(second.x).mul(
        direction.x.mul(zz.mul(4).sub(xx).sub(yy)).mul(-0.4570458),
      ),
    )
    .add(decodeShRgb(second.y).mul(direction.z.mul(xx.sub(yy)).mul(1.4453057)))
    .add(
      decodeShRgb(second.z).mul(
        direction.x.mul(xx.sub(yy.mul(3))).mul(-0.5900436),
      ),
    );
}).setLayout({
  name: "gslEvaluateSH3",
  type: "vec3",
  inputs: [
    { name: "first", type: "uvec4" },
    { name: "second", type: "uvec4" },
    { name: "direction", type: "vec3" },
  ],
});
const evaluateSH4 = N.Fn(([previous, first, second, direction]) => {
  const xx = direction.x.mul(direction.x);
  const yy = direction.y.mul(direction.y);
  const zz = direction.z.mul(direction.z);
  const xy = direction.x.mul(direction.y);
  const yz = direction.y.mul(direction.z);
  const xz = direction.x.mul(direction.z);
  return decodeShRgb(previous)
    .mul(xy.mul(xx.sub(yy)).mul(2.50334294))
    .add(decodeShRgb(first.x).mul(yz.mul(xx.mul(3).sub(yy)).mul(-1.77013077)))
    .add(decodeShRgb(first.y).mul(xy.mul(zz.mul(7).sub(1)).mul(0.9461747)))
    .add(decodeShRgb(first.z).mul(yz.mul(zz.mul(7).sub(3)).mul(-0.66904654)))
    .add(
      decodeShRgb(first.w).mul(
        zz.mul(zz.mul(35).sub(30)).add(3).mul(0.10578555),
      ),
    )
    .add(decodeShRgb(second.x).mul(xz.mul(zz.mul(7).sub(3)).mul(-0.66904654)))
    .add(
      decodeShRgb(second.y).mul(
        xx.sub(yy).mul(zz.mul(7).sub(1)).mul(0.47308735),
      ),
    )
    .add(decodeShRgb(second.z).mul(xz.mul(xx.sub(yy.mul(3))).mul(-1.77013077)))
    .add(
      decodeShRgb(second.w).mul(
        xx
          .mul(xx.sub(yy.mul(3)))
          .sub(yy.mul(xx.mul(3).sub(yy)))
          .mul(0.62583574),
      ),
    );
}).setLayout({
  name: "gslEvaluateSH4",
  type: "vec3",
  inputs: [
    { name: "previous", type: "uint" },
    { name: "first", type: "uvec4" },
    { name: "second", type: "uvec4" },
    { name: "direction", type: "vec3" },
  ],
});
export function createGenerateProgram({
  uniforms,
  modifier,
  language = "glsl",
}) {
  const modify = nodeModifier(modifier, "Mesh", language, uniforms);
  const sampleBlind = createBlindSelection(uniforms);
  const bindUniform = (name, type) => uniformBinding(uniforms, name, type);
  const bindTexture = (name) => textureBinding(uniforms, name, true);
  const targetCount = bindUniform("targetCount", "uint");
  const stochasticSeedBase = bindUniform("stochasticSeedBase", "uint");
  const sourceSplats = bindTexture("sourceSplats");
  const sourceSplats2 = bindTexture("sourceSplats2");
  const sourceLayerBits = bindUniform("sourceLayerBits", "uint");
  const sourceLayerMask = bindUniform("sourceLayerMask", "uint");
  const sourceBlockBits = bindUniform("sourceBlockBits", "uint");
  const sourcePackedGroups = bindUniform("sourcePackedGroups", "bool");
  const sourceBlocks = bindTexture("sourceBlocks");
  const sourceOpacities = bindTexture("sourceOpacities");
  const sourceIndexMode = bindUniform("sourceIndexMode", "uint");
  const sourceIndices = bindTexture("sourceIndices");
  const numSh = bindUniform("numSh", "int");
  const shPaletteStride = bindUniform("shPaletteStride", "uint");
  const shPaletteLayout = bindUniform("shPaletteLayout", "uvec4");
  const shLabelsTexture = bindTexture("shLabelsTexture");
  const shBlock0Texture = bindTexture("shBlock0Texture");
  const shBlock1Texture = bindTexture("shBlock1Texture");
  const shBlock2Texture = bindTexture("shBlock2Texture");
  const shBlock3Texture = bindTexture("shBlock3Texture");
  const shBlock4Texture = bindTexture("shBlock4Texture");
  const shBlock5Texture = bindTexture("shBlock5Texture");
  const objectBasis = bindUniform("objectBasis", "mat3");
  const objectOffset = bindUniform("objectOffset", "vec3");
  const objectLnScale = bindUniform("objectLnScale", "vec3");
  const objectQuaternion = bindUniform("objectQuaternion", "vec4");
  const objectReflected = bindUniform("objectReflected", "bool");
  const recolor = bindUniform("recolor", "vec4");
  const numSdfs = bindUniform("numSdfs", "int");
  const numEdits = bindUniform("numEdits", "int");
  const sdfTexture = bindTexture("sdfTexture");
  const editTexture = bindTexture("editTexture");
  const loadSdf = (column, index) =>
    load2D(sdfTexture, N.ivec2(N.int(column), index));
  const sampleBlindField = (index, sourceIndex) => {
    const data0 = loadSdf(0, index).toVar();
    const flags = data0.w;
    const distance = N.float(0).toVar();
    const active = flags.bitAnd(BLIND_ACTIVE).notEqual(N.uint(0)).toVar();
    N.If(active, () => {
      const bounds = loadSdf(2, index).toVar();
      const selection = sampleBlind(sourceIndex, data0.xyz, flags, bounds);
      active.assign(selection.active);
      distance.assign(selection.distance);
      N.If(flags.bitAnd(0x100).notEqual(N.uint(0)), () => {
        distance.negateAssign();
      });
    });
    return { flags, distance, active };
  };
  const sampleSdf = (index, position) => {
    const data0 = loadSdf(0, index).toVar();
    const flags = data0.w;
    const sdfType = flags.bitAnd(0xff).toVar();
    const data5 = loadSdf(5, index).toVar();
    const distanceScale = N.uintBitsToFloat(data5.w).toVar();
    const active = distanceScale.notEqual(0).toVar();
    const distance = N.float(0).toVar();
    N.If(active, () => {
      const data1 = loadSdf(1, index).toVar();
      const data2 = loadSdf(2, index).toVar();
      const sizes = N.uintBitsToFloat(loadSdf(3, index)).toVar();
      const basis = N.mat3(
        N.uintBitsToFloat(data1.xyz),
        N.uintBitsToFloat(data2.xyz),
        N.uintBitsToFloat(data5.xyz),
      );
      const sdfPosition = basis
        .mul(position)
        .add(N.uintBitsToFloat(data0.xyz))
        .toVar();
      distance.assign(
        sdfDistance(sdfType, sdfPosition, sizes).mul(distanceScale),
      );
    });
    return { flags, distance, active };
  };
  const forEachSelection = (first, last, sample, visit) => {
    N.Loop(
      {
        start: first,
        end: last,
        type: "int",
        condition: "<",
        name: "selectionIndex",
      },
      ({ selectionIndex }) => {
        const { flags, distance, active } = sample(selectionIndex);
        N.If(active.not(), () => {
          N.Continue();
        });
        visit(selectionIndex, flags, distance);
      },
    );
  };
  const evaluateEdit = (edit, sourceIndex, position) => {
    const invert = edit.x.bitAnd(0x100).notEqual(N.uint(0));
    const selectionFirst = N.int(edit.y.bitAnd(0xffff)).toVar();
    const selectionCount = N.int(edit.y.shiftRight(16)).toVar();
    const invSoftEdge = N.uintBitsToFloat(edit.z);

    const rgba = N.vec4(0).toVar();
    const mask = N.vec4(0).toVar();
    const factor = N.float(0).toVar();

    const evaluateSelections = (sample, spatial) => {
      N.If(
        selectionCount.equal(1).and(selectionFirst.lessThan(numSdfs)),
        () => {
          const { flags, distance, active } = sample(selectionFirst);
          N.If(active, () => {
            factor.assign(
              sdfEditAmount(
                N.select(invert, distance.negate(), distance),
                invSoftEdge,
              ),
            );
            N.If(factor.greaterThan(0), () => {
              rgba.assign(N.uintBitsToFloat(loadSdf(4, selectionFirst)));
              mask.assign(sdfRgbaMask(flags));
            });
          });
        },
      ).Else(() => {
        const selectionLast = selectionFirst
          .add(selectionCount)
          .min(numSdfs)
          .toVar();
        const distance = N.float(SDF_DISTANCE_LIMIT).toVar();
        const weightSum = N.float(0).toVar();
        const evaluateUnion = () => {
          forEachSelection(
            selectionFirst,
            selectionLast,
            sample,
            (index, flags, value) => {
              distance.assign(distance.min(value));
              // Parent inversion uses the edge of the combined region below.
              const weight = N.select(
                invert,
                1,
                sdfEditAmount(value, invSoftEdge),
              ).toVar();
              N.If(weight.greaterThan(0), () => {
                rgba.addAssign(
                  weight.mul(N.uintBitsToFloat(loadSdf(4, index))),
                );
                mask.addAssign(weight.mul(sdfRgbaMask(flags)));
                weightSum.addAssign(weight);
              });
            },
          );
        };
        if (spatial) {
          const invSmoothAmount = N.uintBitsToFloat(edit.w).toVar();
          N.If(invSmoothAmount.equal(0), evaluateUnion).Else(() => {
            const maxExponent = N.float(0).toVar();
            forEachSelection(
              selectionFirst,
              selectionLast,
              sample,
              (index, flags, value) => {
                const exponent = value.negate().mul(invSmoothAmount).toVar();
                const dominant = weightSum
                  .equal(0)
                  .or(exponent.greaterThan(maxExponent))
                  .toVar();
                const relativeWeight = exponent
                  .sub(maxExponent)
                  .abs()
                  .negate()
                  .exp()
                  .toVar();
                const rescale = N.select(dominant, relativeWeight, 1).toVar();
                const weight = N.select(dominant, 1, relativeWeight).toVar();
                N.If(weight.notEqual(0), () => {
                  const rgbaValue = N.uintBitsToFloat(
                    loadSdf(4, index),
                  ).toVar();
                  const valueMask = sdfRgbaMask(flags).toVar();
                  maxExponent.assign(N.select(dominant, exponent, maxExponent));
                  weightSum.assign(weightSum.mul(rescale).add(weight));
                  rgba.assign(rgba.mul(rescale).add(weight.mul(rgbaValue)));
                  mask.assign(mask.mul(rescale).add(weight.mul(valueMask)));
                });
              },
            );
            N.If(weightSum.notEqual(0), () => {
              distance.assign(
                weightSum.log().negate().sub(maxExponent).div(invSmoothAmount),
              );
            });
          });
        } else {
          evaluateUnion();
        }
        // Fold normalization into the final blend factor for both unions.
        N.If(weightSum.greaterThan(0), () => {
          factor.assign(
            sdfEditAmount(
              N.select(invert, distance.negate(), distance),
              invSoftEdge,
            ).div(weightSum),
          );
        });
      });
    };

    N.If(edit.x.bitAnd(EDIT_BLIND).notEqual(N.uint(0)), () => {
      evaluateSelections(
        (index) => sampleBlindField(index, sourceIndex),
        false,
      );
    }).Else(() => {
      evaluateSelections((index) => sampleSdf(index, position), true);
    });
    return { rgba, mask, factor };
  };
  const loadShBlock = (texture, coord, block) => {
    const value = N.uvec4(0).toVar();
    N.If(shPaletteStride.greaterThan(0), () => {
      value.assign(
        N.uvec4(
          loadArray(shBlock0Texture, coord.add(N.ivec3(0, block, 0))).x,
          loadArray(shBlock0Texture, coord.add(N.ivec3(1, block, 0))).x,
          loadArray(shBlock0Texture, coord.add(N.ivec3(2, block, 0))).x,
          loadArray(shBlock0Texture, coord.add(N.ivec3(3, block, 0))).x,
        ),
      );
    }).Else(() => {
      value.assign(loadArray(texture, coord));
    });
    return value;
  };
  const evaluateSH = N.Fn(([coord, direction]) => {
    const shBlock0 = loadShBlock(shBlock0Texture, coord, 0).toVar();
    const result = evaluateSH1(shBlock0, direction).toVar();
    N.If(numSh.greaterThanEqual(N.int(2)), () => {
      result.addAssign(
        evaluateSH2(
          shBlock0.w,
          loadShBlock(shBlock1Texture, coord, 1),
          direction,
        ),
      );
      N.If(numSh.greaterThanEqual(N.int(3)), () => {
        const shBlock3 = loadShBlock(shBlock3Texture, coord, 3).toVar();
        result.addAssign(
          evaluateSH3(
            loadShBlock(shBlock2Texture, coord, 2),
            shBlock3,
            direction,
          ),
        );
        N.If(numSh.greaterThanEqual(N.int(4)), () => {
          result.addAssign(
            evaluateSH4(
              shBlock3.w,
              loadShBlock(shBlock4Texture, coord, 4),
              loadShBlock(shBlock5Texture, coord, 5),
              direction,
            ),
          );
        });
      });
    });
    return result;
  });
  const addShColor = (rgb, coord, center) => {
    N.If(numSh.greaterThan(N.int(0)), () => {
      const inverseObjectQuaternion = N.vec4(
        objectQuaternion.xyz.negate(),
        objectQuaternion.w,
      );
      const sourceViewDirection = quatVec(
        inverseObjectQuaternion,
        center.add(objectOffset),
      )
        .normalize()
        .toVar();
      N.If(objectReflected, () => {
        sourceViewDirection.x.negateAssign();
      });
      const shCoord = coord.toVar();
      N.If(shPaletteStride.greaterThan(0), () => {
        const label = loadArray(shLabelsTexture, coord).x.toVar();
        shCoord.assign(
          N.ivec3(
            N.int(label.bitAnd(shPaletteLayout.x).shiftLeft(2)),
            N.int(
              label
                .bitAnd(shPaletteLayout.z)
                .shiftRight(shPaletteLayout.y)
                .mul(shPaletteStride),
            ),
            N.int(label.shiftRight(shPaletteLayout.w)),
          ),
        );
      });
      rgb.addAssign(evaluateSH(shCoord, sourceViewDirection));
    });
  };
  const readSourceIndex = (index) => {
    const sourceIndex = N.uint(index).toVar();
    const readIndex = (word) =>
      loadArray(sourceIndices, splatTexCoord(word.shiftRight(2))).element(
        word.bitAnd(3),
      );
    N.If(sourceIndexMode.equal(2), () => {
      const block = loadArray(
        sourceIndices,
        splatTexCoord(index.shiftRight(6)),
      ).xy.toVar();
      const lane = N.uint(index).bitAnd(63);
      N.If(block.y.equal(0), () => {
        sourceIndex.assign(block.x.add(lane));
      }).Else(() => {
        sourceIndex.assign(readIndex(block.y.add(lane)));
      });
    })
      .ElseIf(sourceIndexMode.equal(3), () => {
        const pair = readIndex(N.uint(index).shiftRight(1).add(64)).toVar();
        const first = pair.bitAnd(0x7ffff).toVar();
        const gap = pair.shiftRight(19).toVar();
        const lane = N.uint(index).bitAnd(1);
        sourceIndex.assign(first.add(lane.mul(gap)));
        N.If(lane.equal(1).and(gap.equal(0)), () => {
          sourceIndex.assign(readIndex(first.shiftRight(13)));
        });
      })
      .ElseIf(sourceIndexMode.equal(1), () => {
        sourceIndex.assign(readIndex(index));
      });
    return sourceIndex;
  };

  // `isVisible` keeps camera-relative centers that need decoding and editing.
  const generateValues = (index, deferredColor, isVisible) => {
    const valid = N.bool(false).toVar();
    const center = N.vec3(0).toVar();
    const lnScales = N.vec3(0).toVar();
    const quaternion = N.vec4(0, 0, 0, 1).toVar();
    const rgba = N.vec4(0).toVar();
    const shapeAmount = N.float(0).toVar();
    const stochasticSeed = N.uint(0).toVar();

    N.If(index.lessThan(targetCount), () => {
      const sourceIndex = readSourceIndex(index);
      // Use the source record, not its position in the visible-index list.
      stochasticSeed.assign(sourceIndex.bitXor(stochasticSeedBase));
      const coord = N.ivec3(
        N.int(sourceIndex.bitAnd(SPLAT_TEX_WIDTH - 1)),
        N.int(
          sourceIndex.bitAnd(sourceLayerMask).shiftRight(SPLAT_TEX_WIDTH_BITS),
        ),
        N.int(sourceIndex.shiftRight(sourceLayerBits)),
      ).toVar();
      const sourceA = loadArray(sourceSplats, coord).toVar();
      // SDF transforms are rebased to the mesh origin; center is camera-relative.
      const position = objectBasis.mul(decodeCenter(sourceA)).toVar();
      center.assign(position.add(objectOffset));

      N.If(isVisible ? isVisible(center) : N.bool(true), () => {
        const blockOpacity = N.float(1).toVar();
        N.If(sourceBlockBits.lessThan(N.uint(32)), () => {
          const groupIndex = sourceIndex.shiftRight(sourceBlockBits);
          const packing = N.select(sourcePackedGroups, N.uint(4), N.uint(0));
          const blockMask = sourceLayerMask.shiftRight(
            sourceBlockBits.add(packing),
          );
          const block = groupIndex.shiftRight(packing);
          const group = loadArray(
            sourceBlocks,
            N.ivec3(
              N.int(block.bitAnd(blockMask.min(N.uint(SPLAT_TEX_WIDTH - 1)))),
              N.int(block.bitAnd(blockMask).shiftRight(SPLAT_TEX_WIDTH_BITS)),
              N.int(sourceIndex.shiftRight(sourceLayerBits)),
            ),
          ).r.toVar();
          N.If(sourcePackedGroups, () => {
            group.assign(
              group.shiftRight(groupIndex.bitAnd(15).mul(2)).bitAnd(3),
            );
          });
          blockOpacity.assign(
            N.uintBitsToFloat(
              loadArray(sourceOpacities, splatTexCoord(group)).r,
            ),
          );
        });
        N.If(blockOpacity.greaterThan(0), () => {
          const sourceB = loadArray(sourceSplats2, coord).toVar();
          // Deleted scales are three packed -infinity half floats. Inspect their
          // bits before unpacking so the shader never has to compare infinities.
          const isDeleted = sourceB.y
            .shiftRight(16)
            .equal(N.uint(0xfc00))
            .and(sourceB.z.equal(N.uint(0xfc00fc00)));
          N.If(isDeleted.not(), () => {
            const alphaShape = decodeAlphaShape(sourceA);
            valid.assign(true);
            lnScales.assign(decodeLnScales(sourceB).add(objectLnScale));
            const sourceQuaternion = decodeQuatSmallestThree32(
              sourceB.w,
            ).toVar();
            N.If(objectReflected, () => {
              sourceQuaternion.yz.negateAssign();
            });
            quaternion.assign(quatQuat(objectQuaternion, sourceQuaternion));
            rgba.assign(decodeRgba(sourceB, alphaShape.x));
            shapeAmount.assign(alphaShape.y);
            if (deferredColor) {
              deferredColor.coord.assign(coord);
              deferredColor.center.assign(position);
            } else {
              addShColor(rgba.rgb, coord, position);
            }
            const semanticOpacityDecoded = N.bool(false).toVar();
            N.Loop(
              { start: N.int(0), end: numEdits, type: "int", condition: "<" },
              ({ i: editIndex }) => {
                const edit = load2D(
                  editTexture,
                  N.ivec2(N.int(0), editIndex),
                ).toVar();
                const blendMode = edit.x.bitAnd(0xff);
                const {
                  rgba: sdfRgba,
                  mask: sdfMask,
                  factor,
                } = evaluateEdit(edit, sourceIndex, position);
                const editOpacity = factor
                  .greaterThan(0)
                  .and(sdfMask.a.greaterThan(0));
                N.If(editOpacity.and(semanticOpacityDecoded.not()), () => {
                  rgba.a.assign(
                    decodeSemanticOpacity(rgba.a.clamp(0, 1), shapeAmount),
                  );
                  semanticOpacityDecoded.assign(true);
                });
                // Alpha keeps the original per-edit operations. Native rendering
                // composes RGB edits so SH can wait for the final visibility test.
                const input = deferredColor ? rgba.a : rgba;
                const value = deferredColor ? sdfRgba.a : sdfRgba;
                const mask = deferredColor ? sdfMask.a : sdfMask;
                const one = deferredColor ? N.float(1) : N.vec4(1);
                const target = input.toVar();
                N.If(blendMode.equal(N.uint(0)), () => {
                  target.assign(input.mul(one.add(value).sub(mask)));
                  if (deferredColor) {
                    const scale = N.vec3(1)
                      .add(sdfRgba.rgb.sub(sdfMask.rgb).mul(factor))
                      .toVar();
                    deferredColor.scale.mulAssign(scale);
                    deferredColor.offset.mulAssign(scale);
                  }
                })
                  .ElseIf(blendMode.equal(N.uint(1)), () => {
                    target.assign(input.mul(one.sub(mask)).add(value));
                    if (deferredColor) {
                      const scale = N.vec3(1)
                        .sub(sdfMask.rgb.mul(factor))
                        .toVar();
                      deferredColor.scale.mulAssign(scale);
                      deferredColor.offset.assign(
                        deferredColor.offset
                          .mul(scale)
                          .add(sdfRgba.rgb.mul(factor)),
                      );
                    }
                  })
                  .ElseIf(blendMode.equal(N.uint(2)), () => {
                    target.assign(input.add(value));
                    if (deferredColor)
                      deferredColor.offset.addAssign(sdfRgba.rgb.mul(factor));
                  });
                input.assign(N.mix(input, target, factor));
              },
            );
            if (!deferredColor) rgba.rgb.mulAssign(recolor.rgb);
            const opacityScale = recolor.a.mul(blockOpacity);
            N.If(
              semanticOpacityDecoded
                .not()
                .and(opacityScale.greaterThanEqual(1)),
              () => {
                rgba.a.assign(rgba.a.clamp(0, 1));
              },
            ).Else(() => {
              N.If(semanticOpacityDecoded.not(), () => {
                rgba.a.assign(
                  decodeSemanticOpacity(rgba.a.clamp(0, 1), shapeAmount),
                );
              });
              const semanticOpacity = rgba.a.mul(opacityScale).toVar();
              N.If(semanticOpacity.lessThanEqual(1), () => {
                rgba.a.assign(semanticOpacity.clamp(0, 1));
                shapeAmount.assign(0);
              }).Else(() => {
                rgba.a.assign(1);
                shapeAmount.assign(encodeWideSemanticOpacity(semanticOpacity));
              });
            });
            if (modify) {
              modify({ center, lnScales, quaternion, rgba }, stochasticSeed);
              rgba.a.assign(rgba.a.clamp(0, 1));
              quaternion.assign(quaternion.normalize());
            }
          });
        });
      });
    });

    return {
      valid,
      center,
      lnScales,
      quaternion,
      rgba,
      shapeAmount,
      stochasticSeed,
    };
  };
  const packAccumulator = (generated) => {
    // Reserve half-float alpha -1 for padding, deleted Splats and inactive LOD records.
    const accumulatorA = N.uvec4(0, 0, 0, 0xbc00).toVar();
    const accumulatorB = N.uvec4(0).toVar();
    N.If(generated.valid, () => {
      accumulatorA.assign(
        N.uvec4(
          N.floatBitsToUint(generated.center),
          N.packHalf2x16(
            N.vec2(generated.rgba.a, generated.shapeAmount).clamp(0, 1),
          ),
        ),
      );
      accumulatorB.assign(
        N.uvec4(
          N.packHalf2x16(generated.rgba.rg),
          N.packHalf2x16(N.vec2(generated.rgba.b, generated.lnScales.x)),
          N.packHalf2x16(generated.lnScales.yz),
          encodeQuatSmallestThree32(generated.quaternion),
        ),
      );
    });
    return {
      accumulatorA,
      accumulatorB,
      stochasticSeed: generated.stochasticSeed,
    };
  };
  const generateAccumulator = (index) => packAccumulator(generateValues(index));
  // SDFs update alpha and compose RGB scale/offset in one traversal. Apply the
  // composed color transform after visibility and SH. Composition preserves
  // the affine edit semantics, but can change float32 rounding between edits.
  const prepare = (index, isVisible, eagerColor = false) => {
    if (modify || eagerColor) {
      const generated = generateValues(index);
      return { ...generated, resolveRgb: () => generated.rgba.rgb.max(0) };
    }
    const color = {
      coord: N.ivec3(0).toVar(),
      center: N.vec3(0).toVar(),
      scale: N.vec3(1).toVar(),
      offset: N.vec3(0).toVar(),
    };
    const generated = generateValues(index, color, isVisible);
    return {
      ...generated,
      // Call in the branch that passes projection and screen-footprint culling.
      resolveRgb: () => {
        const rgb = generated.rgba.rgb.toVar();
        addShColor(rgb, color.coord, color.center);
        rgb.assign(rgb.mul(color.scale).add(color.offset));
        rgb.mulAssign(recolor.rgb);
        // Preserve the accumulator's half-float color quantization before
        // the nonnegative clamp and vertex color conversion.
        return N.vec3(
          N.unpackHalf2x16(N.packHalf2x16(rgb.rg)),
          N.unpackHalf2x16(N.packHalf2x16(N.vec2(rgb.b, 0))).x,
        ).max(0);
      },
    };
  };
  return Object.assign(generateAccumulator, { prepare });
}
