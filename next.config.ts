import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the workspace root so Next.js doesn't infer it from a stray
  // package-lock.json in a parent directory (e.g. the home folder).
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
