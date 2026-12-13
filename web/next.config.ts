import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev server only trusts localhost: a page opened at another address (127.0.0.1, the
  // "Network" URL it prints) gets its dev scripts refused and never becomes interactive.
  // Dev only: loopback and private-network addresses.
  allowedDevOrigins: ["127.0.0.1", "0.0.0.0", "[::1]", "10.*.*.*", "172.*.*.*", "192.168.*.*"],
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
};

export default nextConfig;
