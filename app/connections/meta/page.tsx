import { redirect } from "next/navigation";
import { getCurrentUser, hasFullAccess } from "@/lib/auth/currentUser";
import MetaBusiness from "@/components/MetaBusiness";

export default async function MetaBusinessPage() {
  const me = await getCurrentUser();
  if (!me || !hasFullAccess(me.role)) redirect("/connections");
  return <MetaBusiness />;
}
