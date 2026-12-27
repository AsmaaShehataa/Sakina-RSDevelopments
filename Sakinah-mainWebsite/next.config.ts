import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "sakinahegypt.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "sakinah.com.eg",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "cms.sakinahegypt.com",
        pathname: "/uploads/**",
      },
      {
        protocol: "http",
        hostname: "localhost",
        port: "1337",
        pathname: "/uploads/**",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
        port: "1337",
        pathname: "/uploads/**",
      },
    ],
  },
  experimental: {
    // Run PostCSS/Tailwind in worker threads instead of child processes that talk over
    // loopback TCP sockets — some shared hosts (e.g. Hostinger builds) block those.
    turbopackPluginRuntimeStrategy: "workerThreads",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/files/sakinah-company-profile.pdf",
        headers: [
          {
            key: "Content-Disposition",
            value:
              'attachment; filename="Sakinah Developments - Company Profile 2025.pdf"; filename*=UTF-8\'\'Sakinah%20Developments%20-%20Company%20Profile%202025.pdf',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
