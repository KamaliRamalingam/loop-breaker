import { useMemo } from "react";

const names = ["sky", "fog", "white", "dark", "metal", "red", "teal", "gold", "pink", "blue", "earth", "skin", "entrance-floor", "crowd-floor", "media-floor", "stage-floor", "control-floor"] as const;
export type RallyPalette = Record<(typeof names)[number], string>;

/** Three.js cannot parse OKLCH; let a 2D canvas resolve the shared CSS tokens to sRGB. */
export function useRallyPalette(): RallyPalette {
  return useMemo(() => {
    const style = getComputedStyle(document.documentElement);
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas colors are unavailable");
    return Object.fromEntries(names.map((name) => {
      context.fillStyle = style.getPropertyValue(`--rally-${name}`).trim();
      context.fillRect(0, 0, 1, 1);
      const pixel = context.getImageData(0, 0, 1, 1).data;
      return [name, `rgb(${pixel[0] ?? 0},${pixel[1] ?? 0},${pixel[2] ?? 0})`];
    })) as RallyPalette;
  }, []);
}