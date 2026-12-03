import { redirect } from "next/navigation";

// Departments moved to Settings > Admin settings > Departments.
export default function DepartmentsRedirect() {
  redirect("/settings?tab=admin&section=departments");
}
