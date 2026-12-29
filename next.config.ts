import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    // Only the configured private storage origin may render signed Brand Kit logos.
    const storageOrigin = (() => {
      try {
        const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
        return url.protocol === "https:" &&
          !url.username &&
          !url.password &&
          /^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)
          ? url.origin
          : "";
      } catch {
        return "";
      }
    })();
    return [{
      source: "/connect-cards/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    }, ...[
      "/sms-consent/kikrealty/:path*",
      "/sms-consent/myari/:path*",
      "/dashboard/settings/sms-consent",
      "/resources/2027-realtor-accelerator/preferences",
      "/dashboard",
      "/dashboard/goals/:path*",
    ].map((source) => ({
      source,
      headers: [
        {
          key: "Content-Security-Policy",
          value: `default-src 'self'; script-src 'self' 'unsafe-inline' https://clerk.myari.io https://*.clerk.accounts.dev; connect-src 'self' https://clerk.myari.io https://*.clerk.accounts.dev; img-src 'self' data: https://img.clerk.com https://img.clerk.dev https://lh3.googleusercontent.com${storageOrigin ? " " + storageOrigin : ""}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; frame-src https://clerk.myari.io https://*.clerk.accounts.dev; form-action 'self'; base-uri 'self'; frame-ancestors 'none'`,
        },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: "no-store" },
      ],
    }))];
  },
  outputFileTracingIncludes: {
    "/api/campaign-materials/*": ["./private/campaign-materials/*.pdf"],
    "/api/marketing/playbook": [
      "./resources/myari-agent-follow-up-playbook.pdf",
    ],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "img.clerk.com",
      },
    ],
  },
  turbopack: {
    root: process.cwd(),
  },
  webpack: (config) => {
    config.watchOptions = {
      ...config.watchOptions,
      ignored: [
        "**/node_modules/**",
        "**/stitch_voicereach_enterprise_crm/**",
        "**/.next/**",
      ],
    };
    return config;
  },
};

export default nextConfig;

