import { Suspense } from "react";
import { NewsSlider } from "@/components/NewsSlider";
import { getLatestPosts } from "@/lib/blog";
import type { Locale } from "@/i18n/config";

async function NewsContent({ lang }: { lang: Locale }) {
  const posts = await getLatestPosts(8);
  if (!posts.length) return null;
  return <NewsSlider lang={lang} posts={posts} />;
}

/** Home news block — latest posts from sakinah.com.eg/blog. */
export function News({ lang }: { lang: Locale }) {
  return (
    <Suspense fallback={<div className="min-h-[28rem] bg-[#f3f3f3]" />}>
      <NewsContent lang={lang} />
    </Suspense>
  );
}
