# Fingerprint AR

Markerless augmented reality that overlays a procedurally generated **3D fingerprint** on top of your live camera feed. Built with **Next.js**, **React Three Fiber**, and **Three.js**.

No marker/image target is required — the model floats in the camera view and you can orbit, zoom, and scan it.

## Features

- Live camera passthrough (`getUserMedia`) as the AR background
- Markerless 3D fingerprint model rendered on a transparent WebGL layer
- Procedural fingerprint ridges (no external 3D asset needed)
- Animated scan line + framing reticle
- Orbit / pinch-zoom controls, front/back camera flip
- Mobile friendly (safe-area aware, `playsInline`)

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:3000 and allow camera access.

> **Note:** Camera access requires a secure context. `localhost` works for development. To test on a phone, deploy over HTTPS (e.g. Vercel) or use an HTTPS tunnel.

## How it works

- `app/page.js` dynamically imports the AR experience with `ssr: false` (camera + WebGL are browser-only).
- `components/ARExperience.jsx` requests the camera, renders the `<video>` background, and overlays a transparent `<Canvas>`.
- `components/Fingerprint.jsx` builds the fingerprint from concentric perturbed ridge loops (`TubeGeometry`) lifted onto a dome, plus an animated scan line.

## Tech

- Next.js 14 (App Router)
- three
- @react-three/fiber
- @react-three/drei
