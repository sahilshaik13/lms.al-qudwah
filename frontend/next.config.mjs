import path from 'path'
import { fileURLToPath } from 'url'
import { withSentryConfig } from '@sentry/nextjs'

const frontendRoot = path.dirname(fileURLToPath(import.meta.url))

/** @type {import('next').NextConfig} */
const backendUrl = process.env.BACKEND_URL || 'http://127.0.0.1:8000'

const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  distDir: '.next',
  // Monorepo: avoid Turbopack picking repo root (root package-lock.json).
  turbopack: {
    root: frontendRoot,
  },
  // Sentry/OpenTelemetry — must resolve from frontend root under Turbopack.
  serverExternalPackages: ['require-in-the-middle', 'import-in-the-middle'],
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${backendUrl}/api/v1/:path*`,
      },
      {
        source: '/health',
        destination: `${backendUrl}/health`,
      },
    ]
  },
}

const sentryEnabled = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN)

export default sentryEnabled
  ? withSentryConfig(nextConfig, {
      silent: true,
      webpack: {
        treeshake: {
          removeDebugLogging: true,
        },
      },
    })
  : nextConfig
