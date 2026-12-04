// Launch screens of the app installed on an iPhone (Safari, "Add to Home Screen").
// iOS doesn't build them from the manifest: without one, the app opens on a white screen until
// the page arrives. It only takes an image the exact size of the screen, in pixels, so there is
// one per screen size, in the light and in the dark theme. iOS keeps them when the app is added:
// a change only shows after removing it from the home screen and adding it again.
import { THEMES, type Theme } from "./theme";

/** Screens of the iPhones that run current iOS, in portrait: CSS px and pixel ratio. */
const SCREENS = [
  { width: 440, height: 956, ratio: 3 }, // 16 Pro Max, 17 Pro Max
  { width: 430, height: 932, ratio: 3 }, // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  { width: 428, height: 926, ratio: 3 }, // 12 Pro Max, 13 Pro Max, 14 Plus
  { width: 420, height: 912, ratio: 3 }, // Air
  { width: 414, height: 896, ratio: 3 }, // 11 Pro Max
  { width: 414, height: 896, ratio: 2 }, // 11
  { width: 402, height: 874, ratio: 3 }, // 16 Pro, 17, 17 Pro
  { width: 393, height: 852, ratio: 3 }, // 14 Pro, 15, 15 Pro, 16
  { width: 390, height: 844, ratio: 3 }, // 12, 12 Pro, 13, 13 Pro, 14, 16e
  { width: 375, height: 812, ratio: 3 }, // 11 Pro, 12 mini, 13 mini
  { width: 375, height: 667, ratio: 2 }, // SE (2nd and 3rd generation)
];

export interface Splash {
  /** Name in the address: /splash/<file>. */
  file: string;
  /** Image size, in pixels. */
  width: number;
  height: number;
  theme: Theme;
  /** When iOS uses it: that screen, in portrait, with the system in that theme. */
  media: string;
}

export const SPLASHES: Splash[] = SCREENS.flatMap(({ width, height, ratio }) =>
  THEMES.map((theme) => ({
    file: `${width * ratio}x${height * ratio}-${theme}`,
    width: width * ratio,
    height: height * ratio,
    theme,
    media:
      `screen and (device-width: ${width}px) and (device-height: ${height}px) and ` +
      `(-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait) and (prefers-color-scheme: ${theme})`,
  })),
);

/** The links in the page (appleWebApp.startupImage in the metadata). */
export const STARTUP_IMAGES = SPLASHES.map(({ file, media }) => ({ url: `/splash/${file}`, media }));

export function findSplash(file: string): Splash | undefined {
  return SPLASHES.find((s) => s.file === file);
}
