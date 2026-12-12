import Autopilot from "@/components/seo/Autopilot";
import BlogProgress from "@/components/seo/BlogProgress";
import BlogUploader from "@/components/seo/BlogUploader";

// Step 3: which stage the blog is at and how each article does, then the autopilot switch and the queue.
export default function BlogPublishPage() {
  return (
    <div className="flex flex-col gap-5">
      <BlogProgress />
      <Autopilot />
      <BlogUploader />
    </div>
  );
}
