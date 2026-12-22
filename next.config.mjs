/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // 开发模式用默认 .next；npm run up 的生产构建通过 NEXT_DIST_DIR 使用独立目录（.next-build），
  // 避免与正在运行的开发服务器互相覆盖构建产物。
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
