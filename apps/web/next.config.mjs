import { fileURLToPath } from 'node:url';
import createMDX from '@next/mdx';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

const nextConfig = {
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  pageExtensions: ['ts', 'tsx', 'md', 'mdx'],
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@noticelens/shared'],
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }];
  },
};

const withMDX = createMDX({});

export default withMDX(nextConfig);
