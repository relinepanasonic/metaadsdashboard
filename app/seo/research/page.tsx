import { redirect } from "next/navigation";

// Research now lives inside the Keywords screen ("Find new keywords").
export default function Page() {
  redirect("/seo/keywords");
}
