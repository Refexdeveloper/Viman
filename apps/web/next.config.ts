import type { NextConfig } from 'next';

const apiProxy = (process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:4000').replace(/\/+$/, '');

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
