import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Prevent Next.js App Router from treating `.js` files inside
  // `app/events/krillion/node_modules/` (e.g. `color-convert/route.js`) as routes.
  pageExtensions: ["tsx", "ts"],
  images: {
    formats: ["image/avif", "image/webp"],
  },
};

export default nextConfig;
