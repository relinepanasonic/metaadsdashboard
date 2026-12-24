import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/currentUser";
import TopicBank from "@/components/social/TopicBank";

// Staff only: it spends AI credits.
export default async function TopicsPage() {
  const me = await getCurrentUser();
  if (!me || me.role === "client") redirect("/social-media");
  return <TopicBank />;
}
