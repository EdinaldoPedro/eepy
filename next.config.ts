import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    "192.168.0.194",
    "192.168.0.194:3000",
    "http://192.168.0.194:3000",
  ],
  // Endereco antigo, com erro de grafia: mantido para links ja salvos.
  async redirects() {
    return [
      {
        source: "/produtos/ferramentas-agies/:path*",
        destination: "/produtos/ferramentas-ageis/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;