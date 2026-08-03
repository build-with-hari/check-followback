import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  basePath: "/check-followback",
  assetPrefix: "/check-followback",
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
