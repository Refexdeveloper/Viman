import type { NextConfig } from 'next';
import { networkInterfaces } from 'node:os';

const apiProxy = (process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:4000').replace(/\/+$/, '');

function allowedDevOrigins() {
  const hosts = new Set<string>(['10.1.1.16']);
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) hosts.add(entry.address);
    }
  }
  return [...hosts];
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: allowedDevOrigins(),
  async rewrites() {
    return [
      {
        source: '/backend/:path*',
        destination: `${apiProxy}/:path*`,
      },
    ];
  },
};

export default nextConfig;
