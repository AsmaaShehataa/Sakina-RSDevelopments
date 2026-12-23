import { site } from "@/data/site";

export type BlogPost = {
  id: number;
  date: string;
  title: string;
  excerpt: string;
  link: string;
  image: string | null;
};

const BLOG_API = `${site.blogUrl.replace(/\/$/, "")}/wp-json/wp/v2/posts`;

function stripHtml(value: string) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#8211;/g, "–")
    .replace(/&#8217;/g, "’")
    .replace(/\s+/g, " ")
    .trim();
}

type WpPost = {
  id: number;
  date: string;
  link: string;
  title?: { rendered?: string };
  excerpt?: { rendered?: string };
  _embedded?: {
    "wp:featuredmedia"?: Array<{ source_url?: string }>;
  };
};

/** Latest posts from the live Sakinah WordPress blog. */
export async function getLatestPosts(limit = 8): Promise<BlogPost[]> {
  try {
    const url = `${BLOG_API}?per_page=${limit}&orderby=date&order=desc&_embed=1`;
    const res = await fetch(url, {
      next: { revalidate: 3600 },
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as WpPost[];
    if (!Array.isArray(data)) return [];

    return data.map((post) => {
      const media = post._embedded?.["wp:featuredmedia"]?.[0];
      return {
        id: post.id,
        date: post.date.slice(0, 10),
        title: stripHtml(post.title?.rendered ?? ""),
        excerpt: stripHtml(post.excerpt?.rendered ?? ""),
        link: post.link,
        image: media?.source_url ?? null,
      };
    });
  } catch {
    return [];
  }
}
