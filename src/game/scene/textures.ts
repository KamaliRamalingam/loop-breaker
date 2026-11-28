import * as THREE from "three";

export function trackTexture() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const x = c.getContext("2d");
  if (!x) throw new Error("Track texture canvas is unavailable");
  x.fillStyle = "#c2452d"; x.fillRect(0, 0, 256, 256); // red carpet runway
  for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,200,150"},${Math.random() * 0.12})`; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  x.fillStyle = "#ffd24a"; x.fillRect(0, 0, 10, 256); x.fillRect(246, 0, 10, 256);
  x.fillStyle = "rgba(255,240,200,0.85)";
  for (const lx of [85, 171]) for (let y = 0; y < 256; y += 64) x.fillRect(lx - 2, y, 4, 36);
  // marigold border pattern
  x.fillStyle = "#ff9d1c"; for (let y = 0; y < 256; y += 16) { x.beginPath(); x.arc(5, y + 8, 4, 0, 7); x.arc(251, y + 8, 4, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 60); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function groundTexture() {
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const x = c.getContext("2d");
  if (!x) throw new Error("Ground texture canvas is unavailable");
  x.fillStyle = "#3a3550"; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; x.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(20, 120); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function bannerTexture(text: string, bg: string, fg: string) {
  const c = document.createElement("canvas"); c.width = 512; c.height = 128;
  const x = c.getContext("2d");
  if (!x) throw new Error("Banner texture canvas is unavailable");
  const g = x.createLinearGradient(0, 0, 512, 0); g.addColorStop(0, bg); g.addColorStop(1, "#1a0b2e");
  x.fillStyle = g; x.fillRect(0, 0, 512, 128);
  x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(6, 6, 500, 116);
  x.fillStyle = fg;
  let size = 64;
  x.font = `bold ${size}px sans-serif`;
  while (x.measureText(text).width > 470 && size > 16) { size -= 2; x.font = `bold ${size}px sans-serif`; }
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(text, 256, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
