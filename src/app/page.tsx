import type { Route } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { postLoginPathForUser } from "@/lib/integration-api/login-redirect";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  redirect((await postLoginPathForUser(user.id)) as Route);
}
