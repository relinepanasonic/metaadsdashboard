import { Wrench } from "lucide-react";

// This tab used to show made-up numbers (the same for every workspace). It now says plainly that
// there is no live data until real checks exist, instead of showing fake ones.
export default function TechnicalPage() {
  return (
    <div className="glass-panel flex flex-col items-center gap-3 p-10 text-center">
      <Wrench size={28} className="text-slate-500" />
      <div className="text-base font-semibold text-slate-100">Technical checks are not live yet</div>
      <p className="max-w-lg text-xs leading-relaxed text-slate-500">
        The numbers that used to be here were placeholders, so they have been removed. Real checks (robots.txt and AI crawler access, sitemap, page speed, indexing per page) are being added per website.
        For indexing today, use the <b className="text-slate-300">Indexing</b> tab in Backlink Network and the <b className="text-slate-300">Rank Tracker</b>.
      </p>
    </div>
  );
}
