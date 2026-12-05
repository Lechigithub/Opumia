/**
 * Solid3D: a company's real logo, from its own SVG, made into a solid object — extruded, bevelled, lit by the film's light and
 * filmed by a camera that turns around it or flies it in (the channel's 3D Netflix and Sony logos). The faces keep the logo's own
 * colours (it is the brand's look, not ours); its depth, the light, the camera and where it sits are the film's.
 *   import { Solid3D } from "@craft3d"
 */
import React, { useEffect, useMemo, useState } from "react";
import { ThreeCanvas } from "@remotion/three";
import { continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { camAt, type CamKey } from "./craft";

const src = (s: string) => (/^(https?:|data:|\/)/.test(s) ? s : staticFile(s));

function useSvg(path: string) {
  const [data, setData] = useState<ReturnType<SVGLoader["parse"]> | null>(null);
  const [h] = useState(() => delayRender(`svg ${path}`));
  useEffect(() => { fetch(src(path)).then((r) => r.text()).then((t) => { setData(new SVGLoader().parse(t)); continueRender(h); }).catch(() => continueRender(h)); }, [path, h]);
  return data;
}

export const Solid3D: React.FC<{ svg: string; depth: number; bevel: number; x: number; y: number; w: number; light: string; ambient: string; side: string; keys: CamKey[]; spin?: number; fov?: number }> = (p) => {
  const { width: W, height: H, fps } = useVideoConfig(), t = useCurrentFrame() / fps;
  const data = useSvg(p.svg);
  const meshes = useMemo(() => {
    if (!data) return null;
    const box = new THREE.Box2();
    const parts: Array<{ geo: THREE.ExtrudeGeometry; colour: string; layer: number }> = [];
    let layer = 0;  // a logo drawn in layers (an oval, its rim, its script) stands each layer a little in front of the one under it
    for (const path of data.paths) {
      const fill = (path.userData?.style as { fill?: string } | undefined)?.fill;
      if (!fill || fill === "none") continue;
      for (const shape of SVGLoader.createShapes(path)) {
        const g = new THREE.ExtrudeGeometry(shape, { depth: p.depth, bevelEnabled: p.bevel > 0, bevelThickness: p.bevel, bevelSize: p.bevel * 0.6, bevelSegments: 3, curveSegments: 24 });
        g.computeBoundingBox(); box.expandByPoint(new THREE.Vector2(g.boundingBox!.min.x, g.boundingBox!.min.y)); box.expandByPoint(new THREE.Vector2(g.boundingBox!.max.x, g.boundingBox!.max.y));
        parts.push({ geo: g, colour: path.color.getStyle(), layer });
      }
      layer++;
    }
    const size = box.getSize(new THREE.Vector2()), mid = box.getCenter(new THREE.Vector2());
    return { parts, scale: 2 / Math.max(size.x, 1e-6), mid, depth: p.depth };
  }, [data, p.depth, p.bevel]);
  if (!meshes) return null;
  const c = camAt(p.keys, t), turn = ((p.spin ?? 0) * t * Math.PI) / 180;
  // the logo is 2 units wide; the camera stands where the frame is 2 / w units wide at the logo, so it fills w of the width
  const fov = p.fov ?? 30, tan = Math.tan(((fov / 2) * Math.PI) / 180), dist = 1 / (p.w * tan * (W / H));
  return <ThreeCanvas width={W} height={H} camera={{ fov, position: [0, 0, dist], near: 0.01, far: 100 }} style={{ position: "absolute", inset: 0 }}>
    <ambientLight color={p.ambient} intensity={1.1} />
    <directionalLight color={p.light} position={[2.5, 2, 4]} intensity={3.2} />
    <directionalLight color={p.light} position={[-3, -1, -2]} intensity={1.4} />
    <group position={[(p.x - 0.5) * 2 * dist * tan * (W / H) + c.x * 2 * dist * tan * (W / H), -(p.y - 0.5) * 2 * dist * tan - c.y * 2 * dist * tan, 0]} rotation={[0, turn + (c.r * Math.PI) / 180, 0]} scale={c.s}>
      <group scale={[meshes.scale, -meshes.scale, meshes.scale]} position={[-meshes.mid.x * meshes.scale, meshes.mid.y * meshes.scale, (-meshes.depth * meshes.scale) / 2]}>
        {meshes.parts.map((m, i) => <mesh key={i} geometry={m.geo} position={[0, 0, m.layer * meshes.depth * 0.04]}><meshStandardMaterial attach="material-0" color={m.colour} metalness={0.35} roughness={0.35} /><meshStandardMaterial attach="material-1" color={p.side} metalness={0.6} roughness={0.3} /></mesh>)}
      </group>
    </group>
  </ThreeCanvas>;
};
