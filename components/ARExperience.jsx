"use client";

import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Environment } from "@react-three/drei";
import {
  EffectComposer,
  Bloom,
  ChromaticAberration,
  DepthOfField,
  GodRays,
  Glitch,
} from "@react-three/postprocessing";
import { BlendFunction, GlitchMode } from "postprocessing";
import * as THREE from "three";
import Fingerprint from "./Fingerprint";

/* ------------------------------------------------------------------ */
/*  Volumetric light source used by the god-ray pass                   */
/* ------------------------------------------------------------------ */
function Sun({ setRef }) {
  return (
    <mesh ref={setRef} position={[0, 0.4, -3.6]}>
      <sphereGeometry args={[0.42, 32, 32]} />
      <meshBasicMaterial color="#a9f2ff" toneMapped={false} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/*  Post-processing rig: bloom, god rays, DoF focus pull, glitch       */
/* ------------------------------------------------------------------ */
function EffectsRig({ scanning, sunRef }) {
  const [glitch, setGlitch] = useState(false);
  const dofTarget = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  const cycleRef = useRef(-1);
  const glitchUntil = useRef(0);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    // Slow cinematic focus pull between the print and the background.
    dofTarget.z = Math.sin(t * 0.5) * 1.9;

    // Fire a short glitch burst every time the scan sweep completes a pass.
    if (scanning) {
      const phase = Math.floor((t * 1.4) / Math.PI);
      if (phase !== cycleRef.current) {
        cycleRef.current = phase;
        glitchUntil.current = t + 0.32;
      }
    }
    const shouldGlitch = t < glitchUntil.current;
    if (shouldGlitch && !glitch) setGlitch(true);
    if (!shouldGlitch && glitch) setGlitch(false);
  });

  return (
    <EffectComposer disableNormalPass multisampling={4}>
      <DepthOfField
        target={dofTarget}
        focalLength={0.025}
        bokehScale={3.2}
        height={480}
      />
      <Bloom
        intensity={1.7}
        luminanceThreshold={0.15}
        luminanceSmoothing={0.9}
        mipmapBlur
        radius={0.85}
      />
      <GodRays
        sun={sunRef}
        samples={60}
        density={0.95}
        decay={0.92}
        weight={0.5}
        exposure={0.42}
        clampMax={1}
        blur
      />
      <ChromaticAberration
        blendFunction={BlendFunction.NORMAL}
        offset={[0.0009, 0.0012]}
      />
      <Glitch
        active={glitch}
        mode={GlitchMode.SPORADIC}
        delay={[0, 0]}
        duration={[0.1, 0.25]}
        strength={[0.15, 0.4]}
        ratio={0.85}
      />
    </EffectComposer>
  );
}

/* ------------------------------------------------------------------ */
/*  3D scene                                                           */
/* ------------------------------------------------------------------ */
function Scene({ scanning, quality }) {
  const [sunRef, setSunRef] = useState(null);
  const high = quality === "high";

  return (
    <>
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 4, 5]} intensity={1.6} />
      <pointLight position={[-4, -2, 2]} intensity={1.2} color="#00e5ff" />
      <pointLight position={[4, 3, 1]} intensity={1.0} color="#b026ff" />

      <Fingerprint scanning={scanning} quality={quality} />
      <Sun setRef={setSunRef} />

      <Environment preset="night" />
      <OrbitControls
        enablePan={false}
        enableZoom
        minDistance={2.5}
        maxDistance={9}
        enableDamping
        autoRotate
        autoRotateSpeed={0.6}
      />

      {high && sunRef && <EffectsRig scanning={scanning} sunRef={sunRef} />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  AR shell: camera feed + overlay canvas + HUD                       */
/* ------------------------------------------------------------------ */
export default function ARExperience() {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [status, setStatus] = useState("idle"); // idle | starting | running | error
  const [error, setError] = useState("");
  const [facingMode, setFacingMode] = useState("environment");
  const [scanning, setScanning] = useState(true);
  const [quality, setQuality] = useState("high"); // high | low

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode) => {
      setStatus("starting");
      setError("");
      stopStream();

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        setError(
          "Camera API not available. Use a modern browser over HTTPS (or localhost)."
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setStatus("running");
      } catch (err) {
        setStatus("error");
        if (err?.name === "NotAllowedError") {
          setError("Camera permission denied. Allow camera access and retry.");
        } else if (err?.name === "NotFoundError") {
          setError("No camera device found on this system.");
        } else {
          setError(err?.message || "Could not access the camera.");
        }
      }
    },
    [stopStream]
  );

  useEffect(() => {
    startCamera(facingMode);
    return () => stopStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flipCamera = () => {
    const next = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    startCamera(next);
  };

  return (
    <div style={styles.root}>
      {/* Live camera feed = the "real world" behind the AR content */}
      <video
        ref={videoRef}
        style={{
          ...styles.video,
          transform: facingMode === "user" ? "scaleX(-1)" : "none",
        }}
        playsInline
        muted
        autoPlay
      />

      {/* Transparent 3D layer overlaid on the camera (markerless AR) */}
      {status === "running" && (
        <Canvas
          style={styles.canvas}
          dpr={quality === "high" ? [1, 2] : 1}
          gl={{
            alpha: true,
            antialias: true,
            powerPreference: "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
          }}
          camera={{ position: [0, 0, 4.5], fov: 50 }}
        >
          <Scene scanning={scanning} quality={quality} />
        </Canvas>
      )}

      {/* Reticle / framing guide for a markerless placement feel */}
      {status === "running" && (
        <div style={styles.reticle} aria-hidden>
          <div style={styles.reticleCorner("tl")} />
          <div style={styles.reticleCorner("tr")} />
          <div style={styles.reticleCorner("bl")} />
          <div style={styles.reticleCorner("br")} />
        </div>
      )}

      {/* HUD */}
      <div style={styles.hud}>
        <div style={styles.title}>Fingerprint AR</div>
        <div style={styles.subtitle}>Markerless · Live camera</div>
      </div>

      {/* Controls */}
      {status === "running" && (
        <div style={styles.controls}>
          <button style={styles.btn} onClick={() => setScanning((s) => !s)}>
            {scanning ? "Stop scan" : "Start scan"}
          </button>
          <button style={styles.btn} onClick={flipCamera}>
            Flip camera
          </button>
          <button
            style={styles.btn}
            onClick={() => setQuality((q) => (q === "high" ? "low" : "high"))}
          >
            {quality === "high" ? "Quality: High" : "Quality: Low"}
          </button>
        </div>
      )}

      {/* Status / error overlay */}
      {status !== "running" && (
        <div style={styles.overlay}>
          {status === "starting" && <p>Requesting camera…</p>}
          {status === "error" && (
            <>
              <p style={styles.errText}>{error}</p>
              <button
                style={styles.btn}
                onClick={() => startCamera(facingMode)}
              >
                Retry
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const styles = {
  root: {
    position: "fixed",
    inset: 0,
    width: "100%",
    height: "100%",
    overflow: "hidden",
    background: "#000",
  },
  video: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  canvas: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    touchAction: "none",
  },
  reticle: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: "min(70vw, 340px)",
    height: "min(70vw, 340px)",
    transform: "translate(-50%, -50%)",
    pointerEvents: "none",
  },
  reticleCorner: (pos) => {
    const size = 34;
    const t = 3;
    const c = "rgba(0,229,255,0.9)";
    const base = { position: "absolute", width: size, height: size };
    const map = {
      tl: { top: 0, left: 0, borderTop: `${t}px solid ${c}`, borderLeft: `${t}px solid ${c}` },
      tr: { top: 0, right: 0, borderTop: `${t}px solid ${c}`, borderRight: `${t}px solid ${c}` },
      bl: { bottom: 0, left: 0, borderBottom: `${t}px solid ${c}`, borderLeft: `${t}px solid ${c}` },
      br: { bottom: 0, right: 0, borderBottom: `${t}px solid ${c}`, borderRight: `${t}px solid ${c}` },
    };
    return { ...base, ...map[pos] };
  },
  hud: {
    position: "absolute",
    top: "env(safe-area-inset-top, 16px)",
    left: 16,
    padding: "10px 14px",
    background: "rgba(0,0,0,0.35)",
    backdropFilter: "blur(6px)",
    borderRadius: 12,
    pointerEvents: "none",
  },
  title: { fontSize: 16, fontWeight: 700, letterSpacing: 0.4 },
  subtitle: { fontSize: 11, opacity: 0.75, marginTop: 2 },
  controls: {
    position: "absolute",
    bottom: "calc(env(safe-area-inset-bottom, 20px) + 20px)",
    left: 0,
    right: 0,
    display: "flex",
    gap: 12,
    justifyContent: "center",
    flexWrap: "wrap",
    padding: "0 12px",
  },
  btn: {
    appearance: "none",
    border: "1px solid rgba(255,255,255,0.25)",
    background: "rgba(0,0,0,0.45)",
    color: "#fff",
    padding: "12px 18px",
    borderRadius: 999,
    fontSize: 14,
    fontWeight: 600,
    backdropFilter: "blur(6px)",
    cursor: "pointer",
  },
  overlay: {
    position: "absolute",
    inset: 0,
    display: "flex",
    flexDirection: "column",
    gap: 16,
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    padding: 24,
    background: "rgba(0,0,0,0.6)",
  },
  errText: { maxWidth: 360, lineHeight: 1.5, opacity: 0.9 },
};
