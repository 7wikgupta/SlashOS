import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // In production Vercel serves api/analyze.py directly; locally we proxy to scripts/dev_api.py.
  async rewrites() {
    if (process.env.NODE_ENV !== "development") return [];
    return [{ source: "/api/analyze", destination: "http://127.0.0.1:8000/api/analyze" }];
  },
};

export default nextConfig;
