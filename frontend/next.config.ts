import type { NextConfig } from "next";
import path from "node:path";

/**
 * The browser calls the API on the same origin (/api/v1/...), and Next.js forwards it to Django.
 * One address for the whole app, no CORS, and the same setup works locally and when deployed.
 * Point API_PROXY_TARGET at the Django server (default: http://localhost:8000).
 */
const target = (process.env.API_PROXY_TARGET || "http://localhost:8000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  output: "standalone", // small self-contained server for the production Docker image
  outputFileTracingRoot: path.join(__dirname),
  // Django URLs end in "/"; keep Next.js from redirecting them away.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      // Two rules so the trailing "/" Django expects survives the hop.
      { source: "/api/v1/:path*/", destination: `${target}/api/v1/:path*/` },
      { source: "/api/v1/:path*", destination: `${target}/api/v1/:path*` },
    ];
  },
};

export default nextConfig;
