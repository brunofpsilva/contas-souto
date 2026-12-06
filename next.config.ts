import type { NextConfig } from "next";

// Cache Components stays off: every page depends on the session and on the latest data, so they
// are always rendered at request time.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // A simulation's file (a PDF, a print) goes through a server action: up to 4 MB and the form's
    // own bytes, within the 4.5 MB a request to a Vercel function can carry.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
  // Never inside another site's frame; no MIME guessing; the address stays on the app's own pages.
  // (No `form-action`: the Google sign-in leaves the site after a form, and browsers apply it to that redirect.)
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The addresses used to be in Portuguese. The old ones keep working (saved shortcuts, the
  // installed app). "/contas" is even older: it became the settings screen.
  async redirects() {
    return [
      { source: "/despesas", destination: "/expenses", permanent: true },
      { source: "/despesas/nova", destination: "/expenses/new", permanent: true },
      { source: "/despesas/:id/editar", destination: "/expenses/:id/edit", permanent: true },
      { source: "/previsao", destination: "/forecast", permanent: true },
      { source: "/previsao/gastos", destination: "/forecast/spending", permanent: true },
      { source: "/orcamento", destination: "/budget", permanent: true },
      { source: "/orcamento/editar", destination: "/budget/edit", permanent: true },
      { source: "/definicoes", destination: "/settings", permanent: true },
      { source: "/contas", destination: "/settings", permanent: true },
    ];
  },
};

export default nextConfig;
