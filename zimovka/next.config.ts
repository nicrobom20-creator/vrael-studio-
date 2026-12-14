import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export", // статический сайт в out/ (Render Static Site и флешка)
  images: { unoptimized: true },
  trailingSlash: true,
  reactStrictMode: false, // WebGL-сцена: двойной монтаж в dev только мешает
  devIndicators: false,
};

export default nextConfig;
