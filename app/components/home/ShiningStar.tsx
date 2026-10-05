"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Group,
  LatheGeometry,
  PMREMGenerator,
  Points,
  PointsMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useCanvasFrameloop } from "../../lib/use-canvas-frameloop";
import styles from "./home.module.css";

const PARTICLES = 70;
const BURST_SECONDS = 1.4;

// One concave spike pointing up the Y axis: radius pinches towards the tip like the chrome reference.
function spike(length: number, radius: number) {
  const profile: Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    profile.push(new Vector2(radius * Math.pow(1 - t, 2.4) + 0.002, t * length));
  }
  return new LatheGeometry(profile, 32);
}

// Eight-point star: four long spikes on the axes, four short ones on the diagonals, a sphere hub.
function starGeometry() {
  const parts: BufferGeometry[] = [new SphereGeometry(0.17, 32, 16)];
  for (let k = 0; k < 8; k++) {
    const long = k % 2 === 0;
    const g = spike(long ? 1 : 0.58, long ? 0.17 : 0.11);
    g.rotateZ(-(k * Math.PI) / 4);
    parts.push(g);
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}

// Soft round dot, used for both the dust and the glint.
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

type Burst = { points: Points; velocities: Float32Array; born: number };

function Star({ bursts }: { bursts: number }) {
  const { gl, scene } = useThree();
  const group = useRef<Group>(null);
  const glint = useRef<Sprite>(null);
  const live = useRef<Burst[]>([]);
  const pop = useRef(0);
  const geometry = useMemo(starGeometry, []);
  const dot = useMemo(glowTexture, []);

  // Studio-style reflections without loading an HDR file.
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    return () => { env.dispose(); pmrem.dispose(); };
  }, [gl, scene]);

  useEffect(() => {
    if (bursts === 0 || !group.current) return;
    const positions = new Float32Array(PARTICLES * 3);
    const velocities = new Float32Array(PARTICLES * 3);
    for (let i = 0; i < PARTICLES; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 2.2 + Math.random() * 3.2;
      velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      velocities[i * 3 + 1] = Math.sin(phi) * Math.sin(theta) * speed;
      velocities[i * 3 + 2] = Math.cos(phi) * speed * 0.4;
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(positions, 3));
    const points = new Points(geo, new PointsMaterial({ map: dot, size: 0.32, transparent: true, depthWrite: false, blending: AdditiveBlending, color: "#ffffff" }));
    scene.add(points);
    live.current.push({ points, velocities, born: performance.now() / 1000 });
    pop.current = 1;
  }, [bursts, dot, scene]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (group.current) {
      // Slow sway so the chrome reflections slide across the spikes.
      group.current.rotation.y = Math.sin(t * 0.9) * 0.55;
      group.current.rotation.x = Math.sin(t * 0.6) * 0.18;
      group.current.rotation.z = Math.sin(t * 0.35) * 0.12;
      pop.current = Math.max(0, pop.current - delta * 3);
      group.current.scale.setScalar(1 + Math.sin(pop.current * Math.PI) * 0.18);
    }
    if (glint.current) {
      // A bright glint flares at the hub every few seconds.
      const phase = (t % 3.2) / 3.2;
      const flare = phase < 0.18 ? Math.sin((phase / 0.18) * Math.PI) : 0;
      glint.current.scale.setScalar(0.55 + flare * 1.3);
      (glint.current.material as SpriteMaterial).opacity = 0.35 + flare * 0.65;
    }
    const now = performance.now() / 1000;
    live.current = live.current.filter((b) => {
      const age = now - b.born;
      const attr = b.points.geometry.getAttribute("position") as BufferAttribute;
      const drag = (1 - Math.exp(-2.2 * age)) / 2.2; // particles slow down as they drift
      for (let i = 0; i < PARTICLES; i++) {
        attr.array[i * 3] = b.velocities[i * 3] * drag;
        attr.array[i * 3 + 1] = b.velocities[i * 3 + 1] * drag - 0.6 * age * age;
        attr.array[i * 3 + 2] = b.velocities[i * 3 + 2] * drag;
      }
      attr.needsUpdate = true;
      const material = b.points.material as PointsMaterial;
      material.opacity = Math.max(0, 1 - age / BURST_SECONDS);
      if (age < BURST_SECONDS) return true;
      scene.remove(b.points);
      b.points.geometry.dispose();
      material.dispose();
      return false;
    });
  });

  return (
    <group ref={group}>
      <mesh geometry={geometry} scale={[1, 1, 0.55]}>
        <meshStandardMaterial color="#f4f4f4" metalness={1} roughness={0.12} envMapIntensity={1.4} />
      </mesh>
      <sprite ref={glint} position={[0, 0, 0.3]}>
        <spriteMaterial map={dot} transparent depthWrite={false} blending={AdditiveBlending} />
      </sprite>
    </group>
  );
}

export default function ShiningStar() {
  const frameloop = useCanvasFrameloop();
  const [bursts, setBursts] = useState(0);

  return (
    <span className={styles.shiningStar}>
      <span className={styles.shiningStarCanvas} aria-hidden="true">
        <Canvas frameloop={frameloop} dpr={[1, 2]} camera={{ position: [0, 0, 17.5], fov: 30 }} gl={{ alpha: true, antialias: true }}>
          <Star bursts={bursts} />
        </Canvas>
      </span>
      <button type="button" className={styles.shiningStarButton} aria-label="Make the star sparkle" onClick={() => setBursts((n) => n + 1)} />
    </span>
  );
}
