/** Static export: the app runs on any static host (nginx, S3/CloudFront, Azure Static Web Apps)
 *  and talks to the FastAPI backend through /api when NEXT_PUBLIC_API_BASE is set. */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
};
export default nextConfig;
