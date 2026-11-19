import { redirect } from "next/navigation";

/** `/reset` without a token used to 404 — send people to the forgot-password flow. */
export default function ResetIndexPage() {
  redirect("/forgot");
}
