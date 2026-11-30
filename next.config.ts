import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // permite vários `next dev` em paralelo (um por agente) sem brigar pela pasta .next
  distDir: process.env.NEXT_DIST_DIR || '.next',
};

export default nextConfig;
