// Takes the README screenshots (phone size, plus the home page and the mortgage comparison at desktop size; light and dark) of an app running on demo data.
// No login code in the app: this script signs a session cookie with the server's NEXTAUTH_SECRET,
// so it only works against a server you started yourself with a throwaway secret.
//   1. a local database with `npm run db:seed:demo`
//   2. the app on it, with every variable set to a non-empty demo value (variables missing from the
//      environment are read from .env, which may hold real ones):
//      DATABASE_URL=… NEXTAUTH_SECRET=demo NEXTAUTH_URL=http://localhost:3100 ALLOWED_EMAILS=alex@example.com
//      WALLET_API_TOKEN=demo FIXED_SALARIES=Alex:1720,Sam:1580 npx next dev -p 3100
//   3. NEXTAUTH_SECRET=demo npm run screenshots   (uses the installed Chrome; SCREENSHOT_CHANNEL=msedge for Edge)
import { mkdir } from "node:fs/promises";
import { encode } from "next-auth/jwt";
import { chromium } from "playwright";

const base = process.env.SCREENSHOT_URL ?? "http://localhost:3100";
const secret = process.env.NEXTAUTH_SECRET;
if (!secret) {
  console.error("NEXTAUTH_SECRET is not set (use the same throwaway value as the demo server).");
  process.exit(1);
}

// The demo seed's first simulation is /mortgage/1.
const PAGES = {
  home: "/",
  forecast: "/forecast",
  expenses: "/expenses",
  budget: "/budget",
  mortgage: "/mortgage#offers",
  "mortgage-offer": "/mortgage/1",
  "mortgage-compare": "/mortgage/compare",
};
const DEVICES = [
  { suffix: "", viewport: { width: 390, height: 844 }, pages: PAGES },
  { suffix: "-desktop", viewport: { width: 1280, height: 800 }, pages: { home: "/", "mortgage-compare": "/mortgage/compare" }, fullPage: true },
];
const OUT = "docs/screenshots";

const session = await encode({ token: { email: "alex@example.com", name: "Alex Morgan", sub: "demo" }, secret });
const { hostname } = new URL(base);

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.SCREENSHOT_CHANNEL ?? "chrome" });
try {
  for (const theme of ["light", "dark"]) for (const { suffix, viewport, pages, fullPage } of DEVICES) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: theme });
    await context.addCookies(
      [
        ["next-auth.session-token", session],
        ["locale", "en"],
        ["theme", theme],
      ].map(([name, value]) => ({ name, value, domain: hostname, path: "/" })),
    );
    const page = await context.newPage();
    for (const [name, path] of Object.entries(pages)) {
      await page.goto(base + path, { waitUntil: "networkidle" });
      if (new URL(page.url()).pathname === "/login") throw new Error("Redirected to /login: is NEXTAUTH_SECRET the server's?");
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" }); // Next dev indicator
      await page.waitForTimeout(1500); // chart animation
      const file = `${OUT}/${name}${suffix}-${theme}.png`;
      await page.screenshot({ path: file, fullPage });
      console.log(file);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
