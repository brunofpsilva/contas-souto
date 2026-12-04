import { describe, expect, test } from "vitest";
import { findSplash, SPLASHES, STARTUP_IMAGES } from "@/lib/splash";

describe("iPhone launch screens", () => {
  test("each screen has a light and a dark image", () => {
    const screens = new Set(SPLASHES.map((s) => s.media.replace(/ and \(prefers-color-scheme: \w+\)$/, "")));
    expect(SPLASHES).toHaveLength(screens.size * 2);
  });

  test("names and media queries don't repeat", () => {
    expect(new Set(SPLASHES.map((s) => s.file)).size).toBe(SPLASHES.length);
    expect(new Set(SPLASHES.map((s) => s.media)).size).toBe(SPLASHES.length);
  });

  test("the image size is the screen's in pixels", () => {
    const s = findSplash("1179x2556-dark");
    expect(s).toMatchObject({ width: 1179, height: 2556, theme: "dark" });
    expect(s?.media).toContain("(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)");
  });

  test("unknown names have no image", () => {
    expect(findSplash("100x100-light")).toBeUndefined();
    expect(findSplash("1179x2556-blue")).toBeUndefined();
  });

  test("the page links to /splash/<name>", () => {
    expect(STARTUP_IMAGES[0].url).toBe(`/splash/${SPLASHES[0].file}`);
  });
});
