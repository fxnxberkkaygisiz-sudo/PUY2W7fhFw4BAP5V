/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // mailgun.js ve form-data sunucu tarafında; istemci paketine girmesin
  serverExternalPackages: ["mailgun.js", "form-data"],
  // Derleme sırasında eslint stil kurallarını bloklama (tip denetimi açık kalır)
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
