import { fileURLToPath } from 'node:url';
import createMDX from '@next/mdx';

const nextConfig = {
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  pageExtensions: ['ts', 'tsx', 'md', 'mdx'],
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@tenderlens/shared'],
};

const withMDX = createMDX({});

export default withMDX(nextConfig);
