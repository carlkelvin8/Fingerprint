import "./globals.css";

export const metadata = {
  title: "Fingerprint AR",
  description:
    "Markerless augmented reality fingerprint 3D model with live camera, built with Next.js",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
