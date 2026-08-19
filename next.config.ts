import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Portable to an AWS-hosted Node container later — see blueprint §17.
  output: "standalone",
  turbopack: {
    root: path.resolve(__dirname),
  },
  outputFileTracingRoot: path.resolve(__dirname),
};

export default nextConfig;
