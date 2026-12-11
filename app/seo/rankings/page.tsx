import { redirect } from "next/navigation";

// The Rank Tracker is now part of the Keywords screen.
export default function Page() {
  redirect("/seo/keywords");
}
