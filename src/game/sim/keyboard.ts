import type { Input } from "./sim";

export type KeyCommand = Input | "pause" | "mute" | "restart";
const commands: Record<string, KeyCommand> = {
  ArrowUp: "jump", KeyW: "jump", Space: "jump",
  ArrowDown: "slide", KeyS: "slide",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ShiftLeft: "dash", ShiftRight: "dash", KeyQ: "decoy", KeyE: "interact",
  KeyP: "pause", Escape: "pause", KeyM: "mute", KeyR: "restart",
};
const aliases: Record<string, string> = { w: "KeyW", s: "KeyS", a: "KeyA", d: "KeyD", q: "KeyQ", e: "KeyE", p: "KeyP", m: "KeyM", r: "KeyR", " ": "Space", Shift: "ShiftLeft" };

/** Arrow keys use their standard key value even when an embedded browser supplies a bad code. */
export function keyboardCode(event: { key: string; code: string }): string {
  if (event.key.startsWith("Arrow")) return event.key;
  return commands[event.code] || /^Digit[1-5]$/.test(event.code) ? event.code : aliases[event.key.toLowerCase()] ?? aliases[event.key] ?? event.key;
}
export const keyboardCommand = (code: string) => commands[code];

/** Screen-space swipes share the same semantic actions as keyboard and buttons. */
export function swipeCommand(dx: number, dy: number): Input | undefined {
  if (Math.max(Math.abs(dx), Math.abs(dy)) <= 30) return;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy < 0 ? "jump" : "slide";
}

export class KeyPresses {
  private held = new Set<string>();
  press(code: string, repeat: boolean): boolean {
    if (repeat || this.held.has(code)) return false;
    this.held.add(code);
    return true;
  }
  release(code: string) { this.held.delete(code); }
  clear() { this.held.clear(); }
}