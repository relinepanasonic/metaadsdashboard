import Autopilot from "@/components/seo/Autopilot";
import BlogUploader from "@/components/seo/BlogUploader";

// Step 3: the autopilot switch on top, then everything waiting and published.
export default function BlogPublishPage() {
  return (
    <div className="flex flex-col gap-5">
      <Autopilot />
      <BlogUploader />
    </div>
  );
}
