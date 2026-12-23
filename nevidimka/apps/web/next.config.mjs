/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // The local editor accepts 150 MiB plus multipart framing. Route-level
  // checks still enforce each endpoint's own content length and format.
  ...(process.env.NODE_ENV === "development"
    ? {
        // The floating Next badge covers the first tab on small phones.
        devIndicators: false,
        experimental: { middlewareClientMaxBodySize: 151 * 1024 * 1024 },
      }
    : {}),
  transpilePackages: ["@nevidimka/db", "@nevidimka/ai", "@nevidimka/shared-types", "@nevidimka/telegram"],
};

export default nextConfig;
