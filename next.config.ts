import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // permite vários `next dev` em paralelo (um por agente) sem brigar pela pasta .next
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // fontes do PDF da nota fiscal (lidas do disco na hora de gerar)
  outputFileTracingIncludes: {
    '/api/notas/**': ['./src/lib/nfse/danfse/fontes/**/*'],
  },
};

export default nextConfig;
