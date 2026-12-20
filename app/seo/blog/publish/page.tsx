import Autopilot from "@/components/seo/Autopilot";
import KeywordRefillCard from "@/components/seo/KeywordRefillCard";
import BlogPublish from "@/components/seo/BlogPublish";

// Step 3: publishing for the blog, with the Threads autopilot folded away underneath.
export default function BlogPublishPage() {
  return (
    <div className="flex flex-col gap-4">
      <BlogPublish />
      <KeywordRefillCard />
      <Autopilot />
    </div>
  );
}
