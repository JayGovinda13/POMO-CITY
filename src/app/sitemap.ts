import type { MetadataRoute } from "next";
import { PAGES, SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", ...PAGES.map((p) => p.href)].map((path) => ({ url: `${SITE_URL}${path}` }));
}
