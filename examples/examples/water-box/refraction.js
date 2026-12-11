import { GaussianSplatRenderer, SplatModifier } from "gaussian-splat-lite";
import {
  AlwaysDepth,
  Box2,
  Color,
  DepthTexture,
  FloatType,
  HalfFloatType,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Matrix3,
  Matrix4,
  NoBlending,
  PerspectiveCamera,
  Quaternion,
  RenderTarget,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import {
  Fn,
  If,
  colorSpaceToWorking,
  int,
  ivec2,
  max,
  min,
  mix,
  perspectiveDepthToViewZ,
  positionGeometry,
  sRGBTransferEOTF,
  sRGBTransferOETF,
  screenCoordinate,
  screenUV,
  select,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
  viewportUV,
  workingToColorSpace,
} from "three/tsl";
import { NodeMaterial, QuadMesh } from "three/webgpu";

// How many pixels the longer side of the mirror image has.
const mirrorSize = 2048;

// Linear light that has crossed a length of water: the water takes the red
// of it first, and adds a little light of its own.
export function throughWater(color, length) {
  return color
    .mul(vec3(0.62, 0.105, 0.06).mul(length.negate()).exp())
    .add(vec3(0.015, 0.1, 0.12).mul(length.mul(-0.45).exp().oneMinus()));
}

// How much of the ray between two clip positions the view holds, from its
// start.
function shareInView(start, end) {
  // How much of the ray lies on the near side of one edge of the view.
  const kept = (from, to) =>
    select(to.lessThan(0), from.max(0).div(from.max(0).sub(to)), 1);
  return min(
    min(
      kept(start.w.add(start.x), end.w.add(end.x)),
      kept(start.w.sub(start.x), end.w.sub(end.x)),
    ),
    min(
      kept(start.w.add(start.y), end.w.add(end.y)),
      kept(start.w.sub(start.y), end.w.sub(end.y)),
    ),
  );
}

// Pass the scene's GaussianSplatRenderer, perspective camera and, if available,
// environment.mirror. Reserve four consecutive layers starting at waterLayer.
// Call render() after updating the camera, moving objects and water.setView(camera).
export function createWaterRefraction(
  splats,
  scene,
  camera,
  waterLayer = 1,
  sharedMirror = null,
) {
  const renderer = splats.renderer;
  // A splat of the water reads the capture as blurred as the splat is wide:
  // the smaller copies of the capture are for that.
  const target = new RenderTarget(1, 1, {
    depth: 2,
    useArrayDepthTexture: true,
    type: HalfFloatType,
    depthTexture: new DepthTexture(1, 1, FloatType),
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  target.depthTexture.isArrayTexture = true;
  const backgroundLayer = new Vector3(0, 0, 1);
  const hasSolids = uniform(0);
  // The background lies behind the water: its splats need no depth.
  const background = new GaussianSplatRenderer({
    renderer,
    onDirty: splats.onDirty,
    sortRadial: true,
  });
  // Solid things that float in the water are SplatMeshes that addSolid() was
  // given. They are drawn with the water. What they have under the water is
  // drawn once more into the capture, with hard edges and with depth, so
  // that the water shows it bent, and nearer than the bed.
  const solidLayer = waterLayer + 1;
  const solidPass = waterLayer + 2;
  const mirrorPass = waterLayer + 3;
  const solids = new GaussianSplatRenderer({
    renderer,
    onDirty: splats.onDirty,
    depthWrite: true,
    minAlpha: 0.5,
  });
  solids.layers.set(solidPass);
  const floating = new Set();
  // Hides what is above the water while the capture is taken. An eye in the
  // water sees them through the water between.
  const waterline = new SplatModifier({
    uniforms: {
      waterLevel: { type: "worldPosition", value: new Vector3() },
      underWater: { type: "float", value: 0 },
      eye: { type: "worldPosition", value: new Vector3() },
      immersed: { type: "float", value: 0 },
    },
    tsl({ center, color }, u) {
      color.a.mulAssign(
        select(
          u.underWater
            .greaterThan(0.5)
            .and(center.y.greaterThan(u.waterLevel.y)),
          0,
          1,
        ),
      );
      If(u.immersed.greaterThan(0), () => {
        color.rgb.assign(
          sRGBTransferOETF(
            throughWater(
              sRGBTransferEOTF(color.rgb),
              center.sub(u.eye).length().mul(u.immersed),
            ),
          ),
        );
      });
    },
  });
  const level = new Vector3();
  function submerge(under) {
    // A little more than what is under the water: the surface is not level.
    level.set(0, mirror.level + mirror.slack, 0);
    for (const mesh of floating) {
      mesh.setParameter("waterLevel", level);
      // From under the water, all of them show through it.
      mesh.setParameter("underWater", under && !below ? 1 : 0);
      mesh.setParameter("eye", eye);
      // The capture gets the water between from the copy of it.
      mesh.setParameter("immersed", under ? 0 : immersed.value);
    }
  }
  // Their image in the surface is kept on the surface itself: mirror tells
  // which part of the world it covers, and at which height the water lies
  // there. An eye as far under the surface as the camera is above it looks
  // straight up through that part, so the picture holds, for every place on
  // the surface, what the camera sees mirrored there. What is under the
  // water lies nearer than the surface and is left out.
  const mirror = { area: new Box2(), level: 0, slack: 0.03 };
  const images = new GaussianSplatRenderer({
    renderer,
    onDirty: splats.onDirty,
    sortRadial: true,
  });
  images.layers.set(mirrorPass);
  const mirrorTarget = new RenderTarget(1, 1, { type: HalfFloatType });
  // Where the image is read: its own texture, or the part of a shared one
  // that it is copied to, as offset and size in that texture.
  const mirrorPlace = uniform(new Vector4(0, 0, 1, 1));
  const shared = sharedMirror?.target;
  const mirrorCopy = shared && new QuadMesh(new NodeMaterial());
  if (mirrorCopy) {
    const { material } = mirrorCopy;
    material.fragmentNode = texture(mirrorTarget.texture, viewportUV);
    material.depthTest = material.depthWrite = false;
    material.blending = NoBlending;
  }
  const mirrorView = new PerspectiveCamera();
  const upward = new Quaternion().setFromAxisAngle(
    new Vector3(1, 0, 0),
    Math.PI / 2,
  );
  const frame = { left: -1, right: 1, top: 1, bottom: -1 };
  mirrorView.updateProjectionMatrix = function () {
    this.projectionMatrix.makePerspective(
      frame.left,
      frame.right,
      frame.top,
      frame.bottom,
      this.near,
      this.far,
      this.coordinateSystem,
      this.reversedDepth,
    );
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  };
  // The eye under the surface, relative to the eye above it, and how far it
  // is under: 0 while there is no image.
  const mirrorEye = uniform(new Vector4());
  // Where the mirrored part begins, relative to the eye, and one over its size.
  const mirrorArea = uniform(new Vector4());
  const mirrorColors = texture((shared ?? mirrorTarget).texture);
  const view = new PerspectiveCamera();
  const waterView = new PerspectiveCamera();
  const solidView = new PerspectiveCamera();
  const eye = new Vector3();
  const clearColor = new Color();
  const size = new Vector2();
  const backgroundRegion = new Box2(new Vector2(), size);
  const projection = uniform(new Matrix4());
  const nearFar = uniform(new Vector2());
  // How many pixels a length of 1 covers at distance 1.
  const pixels = uniform(0);
  const colors = texture(target.texture);
  const depths = texture(target.depthTexture);
  // One over the length of the water's unit while the eye is in the water.
  const immersed = uniform(0);
  // How far the view spreads to its sides at distance 1, and how it is
  // turned.
  const spread = uniform(new Vector2());
  const turned = uniform(new Matrix3());
  // How far the water reaches along a ray from the eye, and the light on a
  // place under the water, relative to the eye, as a share of plain light:
  // setWater() supplies them.
  let reach;
  let light;
  // The eye is under the water.
  let below = false;

  // Draw the captured color and depth before the water. Background splats
  // then appear exactly once, including when WebGL sorts the animated water
  // at its original positions.
  const copy = new NodeMaterial();
  const pixel = ivec2(screenCoordinate.xy);
  copy.vertexNode = vec4(positionGeometry.xy, 0, 1);
  // An eye in the water sees all of the capture through water: as much of it
  // as lies between, which the faces of the water then draw over where a
  // ray leaves the water sooner.
  copy.fragmentNode = Fn(() => {
    const seen = colors.load(pixel).depth(0).toVar();
    If(immersed.greaterThan(0), () => {
      const far = perspectiveDepthToViewZ(
        depths.load(pixel).depth(0).r,
        nearFar.x,
        nearFar.y,
      ).negate();
      const side = vec2(
        screenUV.x.mul(2).sub(1),
        screenUV.y.mul(-2).add(1),
      ).mul(spread);
      const place = turned.mul(vec3(side, -1).mul(far)).toVar();
      const length = place.length().toVar();
      // Beyond the water it is as bright as the air leaves it.
      const wet = reach ? reach(place.div(length)).toVar() : length;
      const lit = workingToColorSpace(seen, LinearSRGBColorSpace).rgb.mul(
        light ? select(length.lessThan(wet), light(place), 1) : 1,
      );
      const dimmed = throughWater(lit, length.min(wet).mul(immersed)).toVar();
      // Bright light rolls off instead of clipping.
      const over = dimmed.sub(0.85).max(0);
      seen.rgb.assign(
        colorSpaceToWorking(
          vec4(dimmed.min(0.85).add(over.div(over.div(0.15).add(1))), 1),
          LinearSRGBColorSpace,
        ).rgb,
      );
    });
    return seen;
  })();
  copy.depthNode = depths.load(pixel).depth(0).r;
  copy.depthFunc = AlwaysDepth;
  copy.blending = NoBlending;
  const backdrop = new QuadMesh(copy);
  backdrop.frustumCulled = false;
  // Pick rays pass through it.
  backdrop.raycast = () => {};
  backdrop.renderOrder = Number.NEGATIVE_INFINITY;
  backdrop.layers.set(waterLayer);
  const displayLayers = splats.layers.mask;
  splats.layers.set(waterLayer);
  scene.add(background, solids, images, backdrop);

  function capture() {
    camera.updateWorldMatrix(true, false);
    for (const eye of [view, waterView, solidView]) {
      eye.copy(camera, false);
      // The source camera's projection can use a different depth convention.
      eye.updateProjectionMatrix();
      eye.matrixAutoUpdate = false;
      eye.matrix.copy(camera.matrixWorld);
    }
    for (const layer of [waterLayer, solidLayer, solidPass, mirrorPass])
      view.layers.disable(layer);
    waterView.layers.set(waterLayer);
    waterView.layers.enable(solidLayer);
    solidView.layers.set(solidLayer);
    solidView.layers.enable(solidPass);
    background.layers.mask = view.layers.mask;
    background.visible = splats.visible;
    solids.visible = splats.visible && floating.size > 0;
    hasSolids.value = Number(solids.visible);

    // The eye under the surface. Close to the surface it would have to see
    // all the way round.
    eye.setFromMatrixPosition(camera.matrixWorld);
    const { area, level } = mirror;
    const under = eye.y - level;
    images.visible = solids.visible && under > 0 && !area.isEmpty();
    mirrorEye.value.set(0, 0, 0, 0);
    if (images.visible) {
      const depth = Math.max(
        under,
        0.02 * Math.max(area.max.x - area.min.x, area.max.y - area.min.y),
      );
      // As the camera draws: its depth convention above all.
      mirrorView.copy(camera, false);
      mirrorView.position.set(eye.x, level - depth, eye.z);
      mirrorView.quaternion.copy(upward);
      mirrorView.scale.set(1, 1, 1);
      mirrorView.updateMatrix();
      mirrorView.near = depth;
      mirrorView.far = depth + camera.far;
      frame.left = area.min.x - eye.x;
      frame.right = area.max.x - eye.x;
      frame.bottom = area.min.y - eye.z;
      frame.top = area.max.y - eye.z;
      mirrorView.updateProjectionMatrix();
      mirrorView.layers.set(solidLayer);
      mirrorView.layers.enable(mirrorPass);
      mirrorEye.value.set(0, -under - depth, 0, depth);
      mirrorArea.value.set(
        frame.left,
        frame.bottom,
        1 / (frame.right - frame.left),
        1 / (frame.top - frame.bottom),
      );
      const wide = (frame.right - frame.left) / (frame.top - frame.bottom);
      // Within the space the shared texture has for it.
      const longest = sharedMirror
        ? Math.min(
            mirrorSize,
            wide >= 1
              ? Math.min(sharedMirror.width, sharedMirror.height * wide)
              : Math.min(sharedMirror.height, sharedMirror.width / wide),
          )
        : mirrorSize;
      const width = Math.round(longest * Math.min(1, wide));
      const height = Math.round(longest / Math.max(1, wide));
      mirrorTarget.setSize(width, height);
      if (shared) {
        // In its bottom left corner.
        shared.viewport.set(0, shared.height - height, width, height);
        mirrorPlace.value.set(
          0.5 / shared.width,
          1 - (height - 0.5) / shared.height,
          (width - 1) / shared.width,
          (height - 1) / shared.height,
        );
      } else mirrorPlace.value.set(0, 0, 1, 1);
    }

    renderer.getDrawingBufferSize(size);
    target.setSize(size.x, size.y, 2);
    const previous = renderer.getRenderTarget();
    const cleared = renderer.autoClear;
    const sky = scene.background;
    const skyNode = scene.backgroundNode;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    try {
      renderer.setRenderTarget(target);
      target.texture.mipmapsAutoUpdate = !solids.visible;
      renderer.render(scene, view);
      scene.background = scene.backgroundNode = null;
      if (solids.visible) {
        // Save color and depth before the floating objects cover the background.
        for (const source of [target.texture, target.depthTexture])
          renderer.copyTextureToTexture(
            source,
            source,
            backgroundRegion,
            backgroundLayer,
          );
        target.texture.mipmapsAutoUpdate = true;
        renderer.autoClear = false;
        submerge(true);
        renderer.render(scene, solidView);
        submerge(false);
      }
      if (images.visible) {
        renderer.autoClear = true;
        renderer.setClearColor(0, 0);
        renderer.setRenderTarget(mirrorTarget);
        renderer.render(scene, mirrorView);
        if (mirrorCopy) {
          // Into its part of the shared texture, which nothing clears.
          renderer.autoClear = false;
          renderer.setRenderTarget(shared);
          mirrorCopy.render(renderer);
          shared.viewport.set(0, 0, shared.width, shared.height);
        }
      }
    } finally {
      scene.background = sky;
      scene.backgroundNode = skyNode;
      renderer.autoClear = cleared;
      renderer.setClearColor(clearColor, alpha);
      renderer.setRenderTarget(previous);
    }
    projection.value.copy(view.matrixWorldInverse).setPosition(0, 0, 0);
    projection.value.premultiply(view.projectionMatrix);
    nearFar.value.set(view.near, view.far);
    pixels.value = (size.y / 2) * view.projectionMatrix.elements[5];
    spread.value.set(
      1 / view.projectionMatrix.elements[0],
      1 / view.projectionMatrix.elements[5],
    );
    turned.value.setFromMatrix4(view.matrixWorld);
  }

  const clipToUV = (clip) =>
    clip.xy.div(clip.w.max(1e-5)).mul(vec2(0.5, -0.5)).add(0.5);
  const nearest = renderer.reversedDepthBuffer ? max : min;
  const depthAt = (uv, layer = 0) => {
    // All four texels used by the color filter must lie behind the water.
    const d = depths.gather().sample(uv).depth(layer).toVar();
    const front = nearest(nearest(d.x, d.y), nearest(d.z, d.w));
    return perspectiveDepthToViewZ(front, nearFar.x, nearFar.y).negate();
  };
  const readColor = (uv, level = 0, layer = 0) =>
    workingToColorSpace(
      colors.sample(uv).depth(layer).level(level),
      LinearSRGBColorSpace,
    ).rgb;

  return {
    waterLayer,
    solidLayer,
    // Set area in world XZ and level to the world waterline at the floating object.
    mirror,
    // Let a SplatMesh float in the water: the water shows what it has under
    // the surface, and mirrors the rest. modifiers are the mesh's own.
    addSolid(mesh, modifiers = []) {
      mesh.layers.set(solidLayer);
      mesh.setShaderModifiers([...modifiers, waterline]);
      floating.add(mesh);
    },
    removeSolid(mesh) {
      floating.delete(mesh);
    },
    // What the surface mirrors of the solid things, from a place on it and
    // along the mirrored ray. The place is relative to the eye that rendered
    // the capture. cover is how much of the view they fill there.
    mirrored(surface, direction) {
      // A face that tilts looks past what a level one shows: further past
      // the further away the thing is. How far away it is, is a guess.
      const ahead = surface.add(direction.mul(0.3)).sub(mirrorEye.xyz).toVar();
      const onSurface = ahead.xz.mul(mirrorEye.w.div(ahead.y.max(1e-4)));
      const uv = onSurface.sub(mirrorArea.xy).mul(mirrorArea.zw).toVar();
      const image = mirrorColors
        .sample(
          vec2(uv.x, uv.y.oneMinus())
            .clamp(0, 1)
            .mul(mirrorPlace.zw)
            .add(mirrorPlace.xy),
        )
        .level(0);
      const inside = uv.min(uv.oneMinus());
      return {
        color: workingToColorSpace(
          vec4(image.rgb.div(image.a.max(1e-3)), 1),
          LinearSRGBColorSpace,
        ).rgb,
        cover: image.a
          .mul(smoothstep(0, 0.03, inside.x.min(inside.y)))
          .mul(mirrorEye.w.greaterThan(0).and(ahead.y.greaterThan(0))),
      };
    },
    // The capture at a position relative to the eye that rendered it, as
    // blurred as width is wide there.
    colorAt(position, width = 0) {
      const clip = projection.mul(vec4(position, 1)).toVar();
      return readColor(
        clipToUV(clip),
        pixels.mul(width).div(clip.w.max(1e-5)).max(1).log2(),
      );
    },
    // Tell where the eye is: in the air (0), in the water (1), whose unit of
    // length is unit long in the world, or under the water (2).
    eyeAt(where, unit = 1) {
      immersed.value = where === 1 ? 1 / unit : 0;
      below = where === 2;
    },
    // Describe the water to an eye in it, which sees the capture through
    // the water: how far the water reaches along a ray from the eye, as a
    // function of the ray's direction, and the light that falls on a place
    // under the water, as a share of plain light and a function of the
    // place relative to the eye.
    setWater(reaches, shares) {
      reach = reaches;
      light = shares;
      copy.needsUpdate = true;
    },
    // What a face of the water mirrors to an eye inside the water: the
    // capture where the mirrored ray ends. Both positions are relative to the
    // eye. A ray that leaves the view shows the last of the view along it,
    // the more blurred the sooner it leaves: inView is how much of the ray
    // the view holds.
    reflected(surface, landing, width = 0) {
      const start = projection.mul(vec4(surface, 1)).toVar();
      const end = projection.mul(vec4(landing, 1)).toVar();
      const inView = shareInView(start, end).toVar();
      return {
        color: readColor(
          clipToUV(mix(start, end, inView)),
          pixels
            .mul(width)
            .div(start.w.max(1e-5))
            .max(1)
            .log2()
            .add(inView.oneMinus().mul(5)),
        ),
        inView,
        visible: depthAt(clipToUV(start)).greaterThan(start.w),
      };
    },
    // Both positions are relative to the eye that rendered the capture. width
    // is how wide the splat is that asks: lines in the capture that are finer
    // than the splat fade for it instead of breaking into dots.
    sample(surface, landing, width = 0) {
      const start = projection.mul(vec4(surface, 1)).toVar();
      const end = projection.mul(vec4(landing, 1)).toVar();
      const uv = clipToUV(start).toVar();
      const span = end.w.sub(start.w);
      const gap = depthAt(uv).sub(start.w).toVar();
      // An object between the surface and the bed shortens the underwater path.
      const fraction = select(
        span.greaterThan(0),
        gap.div(span.max(1e-5)).clamp(0, 1),
        1,
      ).toVar();
      const hit = mix(start, end, fraction).toVar();
      // A bent ray that leaves the view shows the last of the view along
      // it, the more blurred the sooner it leaves, as a mirrored ray does.
      const inView = shareInView(start, hit).toVar();
      const sampleUV = clipToUV(mix(start, hit, inView)).toVar();
      const sourceUV = uv.toVar();
      const layer = int(0).toVar();
      If(hit.w.greaterThan(0), () => {
        If(depthAt(sampleUV).greaterThan(start.w), () => {
          sourceUV.assign(sampleUV);
        }).ElseIf(hasSolids.greaterThan(0), () => {
          If(depthAt(sampleUV, 1).greaterThan(start.w), () => {
            sourceUV.assign(sampleUV);
            layer.assign(1);
          });
        });
      });
      return {
        color: readColor(
          sourceUV,
          pixels
            .mul(width)
            .div(start.w.max(1e-5))
            .max(1)
            .log2()
            .add(inView.oneMinus().mul(5)),
          layer,
        ),
        fraction,
        visible: gap.greaterThan(0),
      };
    },
    prepareModifiers(meshes) {
      const pending = [];
      for (const mesh of meshes) {
        const modifiers = mesh.shaderModifiers;
        if (floating.has(mesh)) {
          for (const pass of [splats, solids, images])
            pending.push(pass.prepareShaderModifiers(modifiers));
        } else {
          const pass = mesh.layers.isEnabled(waterLayer) ? splats : background;
          pending.push(pass.prepareShaderModifiers(modifiers));
        }
      }
      return Promise.all(pending);
    },
    async prepare() {
      capture();
      await splats.update({ scene, camera: waterView });
    },
    render() {
      capture();
      const sky = scene.background;
      const skyNode = scene.backgroundNode;
      scene.background = scene.backgroundNode = null;
      try {
        renderer.render(scene, waterView);
      } finally {
        scene.background = sky;
        scene.backgroundNode = skyNode;
      }
    },
    dispose() {
      splats.layers.mask = displayLayers;
      for (const drawn of [backdrop, background, solids, images])
        drawn.removeFromParent();
      copy.dispose();
      background.dispose();
      solids.dispose();
      images.dispose();
      target.dispose();
      mirrorTarget.dispose();
      mirrorCopy?.material.dispose();
    },
  };
}
