// @ts-nocheck
"use client";

/* eslint-disable react/no-unknown-property */
import { Canvas, useFrame } from "@react-three/fiber";
import { forwardRef, useEffect, useMemo, useRef } from "react";
import { Color, Vector2 } from "three";
import { useCanvasFrameloop } from "../lib/use-canvas-frameloop";

const hexToNormalizedRGB = (hex) => {
  hex = hex.replace("#", "");
  return [
    parseInt(hex.slice(0, 2), 16) / 255,
    parseInt(hex.slice(2, 4), 16) / 255,
    parseInt(hex.slice(4, 6), 16) / 255
  ];
};

const FAN_MODE = { center: 0, left: 1, right: 2 };

const vertexShader = `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = `
precision highp float;

uniform vec2 iResolution;
uniform float iTime;
uniform float uSpeed;
uniform float uThreadCount;
uniform float uFrequency;
uniform float uSpread;
uniform float uTaper;
uniform float uPosition;
uniform float uFanMode;
uniform float uGlow;
uniform float uFalloff;
uniform float uThickness;
uniform float uBrightness;
uniform float uOpacity;
uniform float uMirror;
uniform float uShimmer;
uniform float uGrain;
uniform float uGrainIntensity;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;

#define TAU 6.28318530718
#define MAX_THREADS 10

float threadGlow(float x, float str, float dist) {
  return dist / pow(max(x, 1e-4), str);
}

void main() {
  vec2 uv = gl_FragCoord.xy / iResolution.xy;
  float n = max(uThreadCount, 1.0);

  float pinchX = uFanMode < 0.5 ? 0.5 : (uFanMode < 1.5 ? 0.0 : 1.0);

  float spreadDx = uSpread * abs(uv.x - pinchX);
  float baseT = iTime * uSpeed;
  float tauOverN = TAU / n;
  float mirror = uMirror > 0.5 ? sign(pinchX - uv.x) : 1.0;
  bool doShimmer = uShimmer > 0.5;
  float shimmerT = iTime * 1.7;
  float invThickness = 1.0 / max(uThickness, 0.01);
  float xFreq = uv.x * uFrequency;
  float yOff = uv.y - uPosition;
  float ciScale = n > 1.0 ? 1.0 / (n - 1.0) : 0.0;

  vec3 col = vec3(0.0);
  float gsum = 0.0;

  for (int idx = 0; idx < MAX_THREADS; idx++) {
    float i = float(idx);
    if (i >= n) break;

    float amplitude = spreadDx * (1.0 + i * uTaper);
    float shimmer = doShimmer ? sin(shimmerT + i * 1.3) * 0.35 : 0.0;
    float phase = (baseT + i * tauOverN) * mirror + shimmer;

    float sdf = abs(yOff + sin(xFreq + phase) * amplitude) * invThickness;

    float g = threadGlow(sdf, uFalloff, uGlow);
    float ci = i * ciScale;
    vec3 threadCol = mix(uColor1, uColor2, ci);

    col += g * threadCol;
    gsum += g;
  }

  float coreAmt = smoothstep(0.5, 2.2, gsum);
  col = mix(col, uColor3 * gsum, coreAmt * 0.5);
  col *= uBrightness;

  float alpha = clamp(gsum, 0.0, 1.0) * uOpacity;
  vec3 outRgb = col * alpha;

  if (uGrain > 0.5) {
    float gv = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + iTime) * 43758.5453) - 0.5) * uGrainIntensity;
    outRgb = clamp(outRgb + gv, 0.0, 1.0);
    alpha = clamp(alpha + gv, 0.0, 1.0);
  }

  gl_FragColor = vec4(outRgb, alpha);
}
`;

const WebThreadsPlane = forwardRef(function WebThreadsPlane({ uniforms }, ref) {
  useFrame((state, delta) => {
    if (!ref.current) return;
    const { gl } = state;
    ref.current.material.uniforms.iTime.value += delta;
    ref.current.material.uniforms.iResolution.value.set(gl.domElement.width, gl.domElement.height);
  });

  return (
    <mesh ref={ref} frustumCulled={false} scale={[1000, 1000, 1]}>
      <planeGeometry args={[1, 1, 1, 1]} />
      <shaderMaterial uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader} transparent />
    </mesh>
  );
});
WebThreadsPlane.displayName = "WebThreadsPlane";

const WebThreadsBackground = ({
  color1 = "#EF4444",
  color2 = "#3B82F6",
  color3 = "#EAB308",
  speed = 0.2,
  threadCount = 6,
  frequency = 5,
  spread = 0.18,
  taper = 1,
  position = 0.5,
  fanMode = "center",
  glow = 0.02,
  falloff = 0.6,
  thickness = 1.1,
  brightness = 0.6,
  opacity = 1,
  mirror = true,
  shimmer = false,
  grain = true,
  grainIntensity = 0.05
}) => {
  const meshRef = useRef();
  const frameloop = useCanvasFrameloop();

  useEffect(() => {
    // react-three-fiber sometimes measures the container as 0x0 on the very
    // first paint of this route (before layout/fonts settle), and never
    // rechecks until an actual resize fires. Nudge it once, next frame, so
    // the canvas picks up the real size instead of staying blank.
    const id = requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    return () => cancelAnimationFrame(id);
  }, []);

  const uniforms = useMemo(
    () => ({
      iTime: { value: 0 },
      iResolution: { value: new Vector2(1, 1) },
      uSpeed: { value: speed },
      uThreadCount: { value: threadCount },
      uFrequency: { value: frequency },
      uSpread: { value: spread },
      uTaper: { value: taper },
      uPosition: { value: position },
      uFanMode: { value: FAN_MODE[fanMode] ?? 0 },
      uGlow: { value: glow },
      uFalloff: { value: falloff },
      uThickness: { value: thickness },
      uBrightness: { value: brightness },
      uOpacity: { value: opacity },
      uMirror: { value: mirror ? 1 : 0 },
      uShimmer: { value: shimmer ? 1 : 0 },
      uGrain: { value: grain ? 1 : 0 },
      uGrainIntensity: { value: grainIntensity },
      uColor1: { value: new Color(...hexToNormalizedRGB(color1)) },
      uColor2: { value: new Color(...hexToNormalizedRGB(color2)) },
      uColor3: { value: new Color(...hexToNormalizedRGB(color3)) }
    }),
    []
  );

  useEffect(() => {
    uniforms.uSpeed.value = speed;
    uniforms.uThreadCount.value = threadCount;
    uniforms.uFrequency.value = frequency;
    uniforms.uSpread.value = spread;
    uniforms.uTaper.value = taper;
    uniforms.uPosition.value = position;
    uniforms.uFanMode.value = FAN_MODE[fanMode] ?? 0;
    uniforms.uGlow.value = glow;
    uniforms.uFalloff.value = falloff;
    uniforms.uThickness.value = thickness;
    uniforms.uBrightness.value = brightness;
    uniforms.uOpacity.value = opacity;
    uniforms.uMirror.value = mirror ? 1 : 0;
    uniforms.uShimmer.value = shimmer ? 1 : 0;
    uniforms.uGrain.value = grain ? 1 : 0;
    uniforms.uGrainIntensity.value = grainIntensity;
    uniforms.uColor1.value.setRGB(...hexToNormalizedRGB(color1));
    uniforms.uColor2.value.setRGB(...hexToNormalizedRGB(color2));
    uniforms.uColor3.value.setRGB(...hexToNormalizedRGB(color3));
  }, [color1, color2, color3, speed, threadCount, frequency, spread, taper, position, fanMode, glow, falloff, thickness, brightness, opacity, mirror, shimmer, grain, grainIntensity, uniforms]);

  return (
    <Canvas
      className="web-threads-background"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      dpr={[1, 2]}
      frameloop={frameloop}
      gl={{ alpha: true }}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
    >
      <WebThreadsPlane ref={meshRef} uniforms={uniforms} />
    </Canvas>
  );
};

export default WebThreadsBackground;
