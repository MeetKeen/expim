import type { NextConfig } from "next";

const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
};

export default config;
