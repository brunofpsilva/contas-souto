import { ImageResponse } from "next/og";
import { AppIcon } from "@/lib/app-icon";
import { findSplash } from "@/lib/splash";
import { COLORS } from "@/lib/theme";

// Launch screen of the app installed on an iPhone (src/lib/splash.ts): the theme's background
// with the icon in the middle, as the app opens on the background of the same colour.
export async function GET(_req: Request, { params }: RouteContext<"/splash/[file]">) {
  const splash = findSplash((await params).file);
  if (!splash) return new Response(null, { status: 404 });

  const { width, height, theme } = splash;
  const icon = Math.round(width * 0.3);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: COLORS[theme].canvas,
        }}
      >
        <div style={{ display: "flex", width: icon, height: icon }}>
          {/* Corners like the iOS icons'. */}
          <AppIcon size={icon} radius={icon * 0.225} />
        </div>
      </div>
    ),
    { width, height },
  );
}
