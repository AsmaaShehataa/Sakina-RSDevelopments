"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { get } from "@/lib/client/api";
import { homePathForRole } from "@/lib/shared/roles";
import type { Role } from "@/lib/shared/constants";
import { Spinner } from "@/components/ui";

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    get<{ me: { role: Role } }>("/session")
      .then((s) => router.replace(homePathForRole(s.me.role)))
      .catch(() => router.replace("/login"));
  }, [router]);
  return (
    <div className="center-fill">
      <Spinner size={20} />
    </div>
  );
}
