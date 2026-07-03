"use client";

import { useMemo, useRef } from "react";
import { extend, useFrame } from "@react-three/fiber";
import { shaderMaterial, Float, Sparkles } from "@react-three/drei";
import * as THREE from "three";

/* ------------------------------------------------------------------ */
/*  Holographic ridge material                                         */
/* ------------------------------------------------------------------ */
const HolographicMaterial = shaderMaterial(
  {
    uTime: 0,
    uScan: 5.0,
    uColorA: new THREE.Color("#00e5ff"),
    uColorB: new THREE.Color("#b026ff"),
    uColorScan: new THREE.Color("#eafcff"),
    uFresnelPower: 2.2,
    uOpacity: 1.0,
  },
  /* vertex */ `
    varying vec3 vNormalW;
    varying vec3 vViewDir;
    varying vec3 vPosW;
    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vPosW = worldPos.xyz;
      vNormalW = normalize(mat3(modelMatrix) * normal);
      vViewDir = normalize(cameraPosition - worldPos.xyz);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `,
  /* fragment */ `
    uniform float uTime;
    uniform float uScan;
    uniform vec3  uColorA;
    uniform vec3  uColorB;
    uniform vec3  uColorScan;
    uniform float uFresnelPower;
    uniform float uOpacity;
    varying vec3 vNormalW;
    varying vec3 vViewDir;
    varying vec3 vPosW;

    void main() {
      float fres = pow(1.0 - max(dot(normalize(vNormalW), normalize(vViewDir)), 0.0), uFresnelPower);

      // Iridescent base that shifts with view + position.
      float hueShift = 0.5 + 0.5 * sin(uTime * 0.6 + vPosW.x * 1.5 + vPosW.y * 1.5);
      vec3 base = mix(uColorA, uColorB, mix(fres, hueShift, 0.5));

      // Sweeping scan band travelling along Y.
      float d = abs(vPosW.y - uScan);
      float scanGlow = smoothstep(0.35, 0.0, d);

      // Energy pulse running along the ridges.
      float pulse = 0.5 + 0.5 * sin(uTime * 3.0 - length(vPosW.xy) * 6.0);

      vec3 color = base;
      color += uColorScan * scanGlow * 2.2;
      color += uColorA * pulse * 0.25;

      // High dynamic range so bloom lights it up.
      float glow = 0.55 + fres * 2.4 + scanGlow * 2.5 + pulse * 0.3;

      gl_FragColor = vec4(color * glow, uOpacity);
    }
  `
);

/* ------------------------------------------------------------------ */
/*  Glowing particle field (floating "minutiae")                       */
/* ------------------------------------------------------------------ */
const ParticleMaterial = shaderMaterial(
  { uTime: 0, uSize: 90.0, uColor: new THREE.Color("#5ff4ff") },
  /* vertex */ `
    uniform float uTime;
    uniform float uSize;
    attribute float aScale;
    attribute float aSpeed;
    varying float vTw;
    void main() {
      vec3 p = position;
      p.z += sin(uTime * aSpeed + position.x * 4.0) * 0.18;
      p.y += cos(uTime * aSpeed * 0.8 + position.z * 3.0) * 0.14;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = uSize * aScale * (1.0 / -mv.z);
      vTw = 0.5 + 0.5 * sin(uTime * aSpeed * 2.0 + aScale * 10.0);
    }
  `,
  /* fragment */ `
    uniform vec3 uColor;
    varying float vTw;
    void main() {
      vec2 c = gl_PointCoord - 0.5;
      float d = length(c);
      float a = smoothstep(0.5, 0.0, d) * (0.35 + 0.65 * vTw);
      gl_FragColor = vec4(uColor * (1.6 + vTw), a);
    }
  `
);

extend({ HolographicMaterial, ParticleMaterial });

/* ------------------------------------------------------------------ */
/*  Ridge geometry generation                                          */
/* ------------------------------------------------------------------ */
function useRidges({
  count = 26,
  minR = 0.12,
  maxR = 1.95,
  domeHeight = 0.6,
  segments = 260,
} = {}) {
  return useMemo(() => {
    const ridges = [];
    const focusX = 0.35;
    const focusY = -0.15;

    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const radius = THREE.MathUtils.lerp(minR, maxR, t);
      const wobbleAmp = 0.08 + 0.16 * t;
      const phase = i * 0.55;

      const points = [];
      for (let s = 0; s <= segments; s++) {
        const a = (s / segments) * Math.PI * 2;

        let x = Math.cos(a) * radius * 0.92 + focusX * (1 - t);
        let y = Math.sin(a) * radius * 1.12 + focusY * (1 - t);

        x += Math.sin(a * 2 + phase) * wobbleAmp * 0.35;
        y += Math.cos(a * 3 + phase) * wobbleAmp * 0.35;

        const rr = Math.min(1, radius / maxR);
        const z = domeHeight * (1 - rr * rr) + Math.sin(a * 5 + phase) * 0.012;

        points.push(new THREE.Vector3(x, y, z));
      }

      const curve = new THREE.CatmullRomCurve3(points, true, "catmullrom", 0.5);
      const tubeRadius = THREE.MathUtils.lerp(0.028, 0.016, t);
      ridges.push(new THREE.TubeGeometry(curve, segments, tubeRadius, 10, true));
    }
    return ridges;
  }, [count, minR, maxR, domeHeight, segments]);
}

/* ------------------------------------------------------------------ */
/*  Particle field                                                     */
/* ------------------------------------------------------------------ */
function MinutiaeField({ count = 240 }) {
  const matRef = useRef(null);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const r = 0.3 + Math.random() * 2.4;
      const a = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = Math.sin(a) * r * 1.1;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 1.6 + 0.3;
      scales[i] = 0.5 + Math.random() * 1.8;
      speeds[i] = 0.4 + Math.random() * 1.6;
    }
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
    g.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    return g;
  }, [count]);

  useFrame((state) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <points geometry={geometry}>
      <particleMaterial
        ref={matRef}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* ------------------------------------------------------------------ */
/*  Main fingerprint                                                   */
/* ------------------------------------------------------------------ */
export default function Fingerprint({ scanning = true, quality = "high" }) {
  const group = useRef(null);
  const scanRing = useRef(null);
  const ridges = useRidges();
  const high = quality === "high";

  // One shared holographic material instance for every ridge.
  const holoMat = useMemo(() => {
    const m = new HolographicMaterial();
    m.transparent = true;
    m.side = THREE.DoubleSide;
    m.toneMapped = false;
    m.depthWrite = false;
    return m;
  }, []);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;

    if (group.current) group.current.rotation.z += delta * 0.12;

    holoMat.uniforms.uTime.value = t;
    // Scan band position (matches the sweeping ring); parked off-screen when idle.
    holoMat.uniforms.uScan.value = scanning ? Math.sin(t * 1.4) * 2.1 : 999.0;

    if (scanRing.current) {
      scanRing.current.visible = scanning;
      if (scanning) {
        scanRing.current.position.y = Math.sin(t * 1.4) * 2.1;
        const s = 1.6 + 0.5 * Math.sin(t * 1.4 + Math.PI / 2);
        scanRing.current.scale.set(s, s, s);
        scanRing.current.material.opacity = 0.4 + 0.3 * (0.5 + 0.5 * Math.sin(t * 8));
      }
    }
  });

  return (
    <Float speed={1.4} rotationIntensity={0.25} floatIntensity={0.5}>
      <group ref={group} rotation={[-0.28, 0, 0]} scale={1.05}>
        {/* Reflective backing disc */}
        <mesh position={[0, 0, -0.06]}>
          <cylinderGeometry args={[2.25, 2.25, 0.06, 96]} />
          <meshStandardMaterial
            color="#02121a"
            metalness={0.9}
            roughness={0.15}
            envMapIntensity={1.5}
            transparent
            opacity={0.72}
          />
        </mesh>

        {/* Holographic ridges (shared material) */}
        <group>
          {ridges.map((geom, i) => (
            <mesh key={i} geometry={geom} material={holoMat} />
          ))}
        </group>

        {/* Sweeping scan ring */}
        <mesh ref={scanRing} position={[0, 0, 0.66]} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.2, 0.02, 16, 128]} />
          <meshBasicMaterial
            color="#8ffcff"
            transparent
            opacity={0.5}
            toneMapped={false}
          />
        </mesh>

        {/* Floating minutiae + fine sparkle dust */}
        <MinutiaeField count={high ? 240 : 90} />
        <Sparkles
          count={high ? 80 : 30}
          scale={[5, 5, 3]}
          size={3}
          speed={0.4}
          color="#7fe9ff"
          opacity={0.7}
        />
      </group>
    </Float>
  );
}
