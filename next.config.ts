import type { NextConfig } from "next";

// BUILD_STANDALONE=1 is set by the Dockerfile only; `next start` (used by e2e) wants the default output.
const nextConfig: NextConfig = {
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  poweredByHeader: false,
  devIndicators: false,
};

export default nextConfig;
