import type { NextConfig } from "next"

const securityHeaders = [
  { key: "X-Frame-Options",           value: "DENY" },
  { key: "X-Content-Type-Options",    value: "nosniff" },
  { key: "X-DNS-Prefetch-Control",    value: "off" },
  { key: "Referrer-Policy",           value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy",        value: "camera=(), microphone=(), geolocation=()" },
]

const nextConfig: NextConfig = {
  output: "standalone",
  // ExcelJS reads local workbooks. Keep unzipper's optional S3 integration out of webpack.
  serverExternalPackages: ["exceljs"],
  devIndicators: false,
  env: { NEXT_TELEMETRY_DISABLED: "1" },
  outputFileTracingIncludes: {
    "/**": ["./node_modules/bcryptjs/**/*"],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "50mb",
    },
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }]
  },
}

export default nextConfig
