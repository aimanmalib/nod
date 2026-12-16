import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/config";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/dev", "/share-card", "/d/"] }],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
