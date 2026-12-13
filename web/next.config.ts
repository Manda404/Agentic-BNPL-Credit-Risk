import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev server only trusts localhost: without this, a page opened at 127.0.0.1 gets its
  // dev scripts refused and never becomes interactive.
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
};

export default nextConfig;
