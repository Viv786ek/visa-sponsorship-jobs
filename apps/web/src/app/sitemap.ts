import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// Public entry points worth indexing. Submit <SITE_URL>/sitemap.xml in Google Search Console.
const PATHS = ['/', '/discover/', '/jobs/', '/insights/', '/sponsors/', '/accuracy/', '/register/', '/privacy/', '/terms/'];

export default function sitemap(): MetadataRoute.Sitemap {
  if (!SITE_URL) return [];
  const now = new Date();
  return PATHS.map((p, i) => ({
    url: `${SITE_URL}${p}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: i === 0 ? 1 : 0.7,
  }));
}
