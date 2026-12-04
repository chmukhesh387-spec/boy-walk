// 5s walk-cycle test: boy casually strolling through town
// Uses the bridge short's character system (toon.ts, cast.ts) and post chain
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { BlendFunction, BloomEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { World, loadKit } from "./world";
import { InkPass, noInkFallback } from "./ink";
import { LensBlur, GrainEffect } from "./lensblur";
import { GradeEffect, GRADES, GRADE_STRENGTH, gradeFor } from "./grade";
import { Kit } from "./build";
import { person, Pool, bodyFront, KID } from "./cast";
import { Pen } from "./toon";

export const WALK_FRAMES = 150; // 5s at 30fps
export const WALK_FPS = 30;

// Simple camera following the boy
const boyZ = (f: number) => -5 + (f / WALK_FPS) * 2.5; // walks from z=-5 to z=-2.5 over 5s

const camPos = (f: number): [number, number, number] => {
  const z = boyZ(f);
  // Camera slightly behind and above, looking at boy
  return [0, 1.8, z + 8];
};
const camLook = (f: number): [number, number, number] => {
  const z = boyZ(f);
  return [0, 1.6, z + 2];
};

const fwd = new THREE.Vector3(), fpt = new THREE.Vector3();

const useKit = () => {
  const [kit, setKit] = useState<Kit | null>(null);
  const [handle] = useState(() => delayRender("walk kit"));
  useEffect(() => { loadKit().then((k) => { setKit(k); continueRender(handle); }); }, [handle]);
  return kit;
};

// Pre-render character canvases for the walk cycle
const useCharCanvas = () => {
  const [canvasPool, setCanvasPool] = useState<Pool | null>(null);
  const [handle] = useState(() => delayRender("char canvas"));
  useEffect(() => {
    // Pre-render all walk phases for the KID outfit (mode="stroll")
    const pool = new Pool();
    // stroll mode: 3% bob, phase 0-2π over ~24 frames (0.8s per step)
    const phases = 24;
    for (let i = 0; i < phases; i++) {
      const phase = (i / phases) * Math.PI * 2;
      // Front-facing stroll cycle
      const c = bodyFront({ outfit: KID, phase, mode: "stroll", expression: "neutral" });
      pool.set(`stroll-${i}`, c);
    }
    setCanvasPool(pool);
    continueRender(handle);
  }, [handle]);
  return canvasPool;
};

const Inner: React.FC<{ kit: Kit; pool: Pool }> = ({ kit, pool }) => {
  const f = useCurrentFrame();
  const { camera, scene } = useThree();
  const world = useMemo(() => new World(kit), [kit]);
  const target = useMemo(() => new THREE.Vector3(), []);
  const on = useMemo(() => ({ ink: true, lens: true, pre: true, bloom: true, grade: true, grain: false }), []);

  const fx = useMemo(() => ({
    ink: new InkPass(scene, camera as THREE.PerspectiveCamera),
    lens: new LensBlur({ maxCoC: 24, nearScale: 1.2 }),
    bloom: (() => {
      const b = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 });
      const mip = b.mipmapBlurPass;
      const setSize = mip.setSize.bind(mip);
      mip.setSize = (w: number, h: number) => setSize(Math.round((1920 * w) / Math.max(h, 1)), 1920);
      return b;
    })(),
    tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    grade: new GradeEffect(GRADES.day, GRADE_STRENGTH.day),
    grain: new GrainEffect({ amount: 0.025, cellPx: 1.5 }),
  }), [camera, scene]);

  useEffect(() => () => fx.ink.dispose(), [fx]);

  const post = useMemo(() => (
    <EffectComposer multisampling={4}>
      {on.ink ? <primitive object={fx.ink} dispose={null} /> : null}
      {on.lens && on.pre ? <primitive object={fx.lens.pre} dispose={null} /> : null}
      {on.lens ? <primitive object={fx.lens.main} dispose={null} /> : null}
      {on.bloom ? <primitive object={fx.bloom} dispose={null} /> : null}
      <primitive object={fx.tone} dispose={null} />
      {on.grade ? <primitive object={fx.grade} dispose={null} /> : null}
      {on.grain ? <primitive object={fx.grain} dispose={null} /> : null}
    </EffectComposer>
  ), [fx, on]);

  const cam = camera as THREE.PerspectiveCamera;

  // Update world (town)
  target.copy(world.update(1, f, cam, scene));
  noInkFallback(world.root);

  // Camera follows boy
  cam.position.set(...camPos(f));
  cam.lookAt(...camLook(f));

  // DOF: focus on boy's eyes, moderate cInf for close-up feel
  cam.getWorldDirection(fwd);
  const boyEyeZ = boyZ(f);
  fpt.set(0, 1.6, boyEyeZ);
  fx.lens.focus = Math.max(0.3, fpt.sub(cam.position).dot(fwd));
  fx.lens.cInf = 12; // close-up DOF (cInf px at 1080)

  // Grade for day light
  gradeFor(fx.grade, "day");
  fx.grain.seed = f;

  // Character: pick canvas for current walk phase
  // 0.8s per step = 24 frames, so phase advances every frame
  const phaseIdx = f % 24;
  const charCanvas = pool.get(`stroll-${phaseIdx}`);

  return (
    <>
      <primitive object={world.root} dispose={null} />
      {/* Character billboard on NOINK layer (3) */}
      <primitive object={person(charCanvas, 0, 1.6, boyZ(f), 1, pool)} dispose={null} />
      {post}
    </>
  );
};

export const WalkTest: React.FC = () => {
  const f = useCurrentFrame();
  const kit = useKit();
  const pool = useCharCanvas();
  if (!kit || !pool) return null;

  return (
    <AbsoluteFill style={{ background: "#cfe3f2" }}>
      <ThreeCanvas width={1080} height={1920} shadows gl={{ antialias: false, stencil: false, powerPreference: "high-performance", toneMappingExposure: 1.0 }}
        camera={{ fov: 40, near: 0.2, far: 1500 }}>
        <Inner kit={kit} pool={pool} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};