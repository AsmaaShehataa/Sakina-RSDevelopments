"use client";
import { use } from "react";
import { TokenPage } from "@/components/token-page";

export default function ActivatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  return <TokenPage kind="activate" token={token} />;
}
