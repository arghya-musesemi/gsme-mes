import type { NextConfig } from "next";
import path from "node:path";

// On Vercel, @vercel/next re-roots .next and the .nft.json file traces to
// /vercel/path0 itself. Pinning `output: "standalone"` or `outputFileTracingRoot`
// fights that re-rooting: the build compiles, then Vercel's onBuildComplete hook
// fails with ENOENT on .next/next-server.js.nft.json. It only reproduces under
// `vercel build`, which is why local `next build` passes.
//
// These two settings exist for the AWS-hosted Node container (blueprint §17),
// so keep them everywhere except Vercel rather than dropping them.
const isVercel = process.env.VERCEL === "1";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  ...(isVercel
    ? {}
    : {
        output: "standalone",
        outputFileTracingRoot: path.resolve(__dirname),
      }),
};

export default nextConfig;
