"use client";
import { use, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Spinner } from "@/components/ui";

/** Deep link `/tasks/HR-005` → open the side panel on Today (or stay and rely on host). */
export default function TaskDeepLinkPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = use(params);
  const router = useRouter();
  const sp = useSearchParams();
  const comment = sp.get("comment");
  const tab = sp.get("tab");

  useEffect(() => {
    const q = new URLSearchParams();
    q.set("task", key);
    if (comment) q.set("comment", comment);
    if (tab) q.set("tab", tab);
    router.replace(`/today?${q.toString()}`);
  }, [key, comment, tab, router]);

  return (
    <div className="center-fill">
      <Spinner size={20} />
    </div>
  );
}
