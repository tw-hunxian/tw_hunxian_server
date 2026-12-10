/** @type {import('next').NextConfig} */

/**
 * 客户端 + API 一体包：页面与 /api/* 同进程。
 */
const nextConfig = {
  reactStrictMode: true,
  typescript: {
    ignoreBuildErrors: false,
  },
}

module.exports = nextConfig
