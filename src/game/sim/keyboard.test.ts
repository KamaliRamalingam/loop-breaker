import { describe, expect, it } from "vitest";
import { keyboardCode, keyboardCommand, KeyPresses } from "./keyboard";

describe("keyboard controls", () => {
  it.each([
    ["ArrowUp", "jump"], ["KeyW", "jump"], ["Space", "jump"],
    ["ArrowDown", "slide"], ["KeyS", "slide"],
    ["ArrowLeft", "left"], ["KeyA", "left"], ["ArrowRight", "right"], ["KeyD", "right"],
    ["ShiftLeft", "dash"], ["ShiftRight", "dash"], ["KeyQ", "decoy"], ["KeyE", "interact"], ["KeyP", "pause"], ["Escape", "pause"], ["KeyM", "mute"], ["KeyR", "restart"],
  ])("%s invokes %s", (code, action) => expect(keyboardCommand(code)).toBe(action));
  it("recognises ArrowUp from event.key even with an incorrect code", () => {
    expect(keyboardCommand(keyboardCode({ key: "ArrowUp", code: "Unidentified" }))).toBe("jump");
    expect(keyboardCommand(keyboardCode({ key: "ArrowUp", code: "ArrowDown" }))).toBe("jump");
  });
  it("supports letters and Space when code is missing", () => {
    expect(keyboardCommand(keyboardCode({ key: "W", code: "" }))).toBe("jump");
    expect(keyboardCommand(keyboardCode({ key: " ", code: "" }))).toBe("jump");
  });
  it("holding a key invokes one action and releasing permits the next", () => {
    const keys = new KeyPresses();
    expect(keys.press("ArrowUp", false)).toBe(true);
    expect(keys.press("ArrowUp", true)).toBe(false);
    expect(keys.press("ArrowUp", false)).toBe(false);
    keys.release("ArrowUp"); expect(keys.press("ArrowUp", false)).toBe(true);
  });
  it("clearing at a lifecycle boundary releases stuck keys but not repeat events", () => {
    const keys = new KeyPresses(); keys.press("ArrowUp", false); keys.clear();
    expect(keys.press("ArrowUp", true)).toBe(false);
    expect(keys.press("ArrowUp", false)).toBe(true);
  });
});