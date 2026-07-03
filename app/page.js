"use client";

import dynamic from "next/dynamic";

// The AR experience relies on the browser camera (getUserMedia) and WebGL,
// so it must never be server-side rendered.
const ARExperience = dynamic(() => import("@/components/ARExperience"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#000",
      }}
    >
      Loading AR…
    </div>
  ),
});

export default function Home() {
  return <ARExperience />;
}
