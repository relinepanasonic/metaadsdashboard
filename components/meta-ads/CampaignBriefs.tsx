"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Copy, ExternalLink, Film, ImageIcon, Loader2, Plus, Rocket, Save, Trash2, Upload } from "lucide-react";
import CustomSelect from "@/components/CustomSelect";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatIDR, formatNumber } from "@/lib/format";
import { createProblems, fullName, GUIDE, runDays } from "@/lib/meta/campaignBrief";
import { adCopy, briefTargets, cleanPlan, unknownNumbers, type AdMedia, type AdPlan, type PlanAd, type ProductBrief } from "@/lib/meta/productBrief";
import { createClient } from "@/lib/supabase/client";

interface Campaign { id: string; name: string; status: string; briefId: string | null }
interface Options {
  accounts: { id: string; name: string }[];
  accountId: string;
  pages: { id: string; name: string; instagram: { username: string } | null }[];
  library: { name: string; thumbnail: string; media: AdMedia }[];
  pageId: string;
}

const MAX_MB = 50; // the storage limit for one file
const inputCls = "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
const ghost = "inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] disabled:opacity-40";
const primary = "inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 px-3.5 py-2 text-xs font-bold text-cyan-200 ring-1 ring-cyan-400/40 hover:bg-cyan-500/30 disabled:opacity-40";

class ApiError extends Error {
  constructor(message: string, readonly brief?: ProductBrief) { super(message); }
}
async function api(url: string, body?: unknown, method = body ? "POST" : "GET") {
  const r = await fetch(url, { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const json = await r.json().catch(() => ({ ok: false, error: r.status === 504 ? "This took too long. Reload the page to see how far it got." : `Something went wrong (${r.status}).` }));
  if (!json.ok) throw new ApiError(json.error || "Something went wrong.", json.brief);
  return json;
}

const planOf = (b: ProductBrief | null) => (b?.plan ? cleanPlan(b.plan, b.sell_by) : null);

function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className ?? "inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* the text stays selectable */ }
      }}
    >
      {done ? <Check size={12} /> : <Copy size={12} />} {done ? "Copied" : label}
    </button>
  );
}

function Editable({ label, value, onChange, rows = 1, locked }: { label: string; value: string; onChange: (v: string) => void; rows?: number; locked: boolean }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-400">{label}</span>
        <CopyButton text={value} />
      </div>
      <textarea aria-label={label} value={value} rows={rows} readOnly={locked} onChange={(e) => onChange(e.target.value)} className={`${inputCls} resize-y leading-relaxed`} />
    </div>
  );
}

export default function CampaignBriefs() {
  const ws = useWorkspace();
  const clientId = ws.workspaceId;
  const clientName = ws.workspace?.name ?? "";

  const [briefs, setBriefs] = useState<ProductBrief[]>([]);
  const [openId, setOpenId] = useState("");
  const [plan, setPlan] = useState<AdPlan | null>(null);
  const [dirty, setDirty] = useState(false);
  const [text, setText] = useState("");
  const [options, setOptions] = useState<Options | null>(null);
  const [optionsError, setOptionsError] = useState("");
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [campaignError, setCampaignError] = useState("");
  const [needsMigration, setNeedsMigration] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(""); // what is running: "import", "create", "media:<ad>", ...
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const current = useRef(clientId); // an answer for a workspace the user has left is dropped
  current.current = clientId;

  const brief = briefs.find((b) => b.id === openId) ?? null;
  const t = useMemo(() => (brief ? briefTargets(brief, runDays(brief.setup?.start, brief.setup?.end)) : null), [brief]);
  const live = !!brief?.created?.done_at;
  const started = !!brief?.created?.campaign_id;
  const account = brief?.setup?.account_id ?? "";

  const show = useCallback((b: ProductBrief | null) => { setOpenId(b?.id ?? ""); setPlan(planOf(b)); setDirty(false); setText(""); }, []);
  const keep = (b: ProductBrief) => setBriefs((list) => (list.some((x) => x.id === b.id) ? list.map((x) => (x.id === b.id ? b : x)) : [...list, b]));

  const loadCampaigns = useCallback(async () => {
    setCampaignError("");
    try {
      const r = await api(`/api/meta/briefs?${new URLSearchParams({ clientId, clientName, campaigns: "1" })}`);
      if (current.current === clientId) setCampaigns(r.campaigns);
    } catch (e) {
      if (current.current === clientId) setCampaignError((e as Error).message);
    }
  }, [clientId, clientName]);

  useEffect(() => {
    if (ws.loading) return;
    setBriefs([]); setCampaigns(null); setOptions(null); setNote(null); setNeedsMigration(false); show(null);
    if (!clientId) { setLoading(false); return; }
    setLoading(true);
    api(`/api/meta/briefs?${new URLSearchParams({ clientId })}`)
      .then((r) => {
        if (current.current !== clientId) return;
        setBriefs(r.briefs); setNeedsMigration(r.needsMigration); show(r.briefs.at(-1) ?? null);
        if (r.briefs.length > 0) loadCampaigns();
      })
      .catch((e) => current.current === clientId && setNote({ ok: false, text: (e as Error).message }))
      .finally(() => current.current === clientId && setLoading(false));
  }, [ws.loading, clientId, show, loadCampaigns]);

  // The ad accounts, Pages and existing videos, once there is a brief to create.
  useEffect(() => {
    if (!openId || live || needsMigration) return;
    let alive = true;
    setOptionsError("");
    api(`/api/meta/briefs?${new URLSearchParams({ clientId, options: "1", ...(account ? { account } : {}) })}`)
      .then((r) => alive && setOptions(r))
      .catch((e) => alive && setOptionsError((e as Error).message));
    return () => { alive = false; };
  }, [openId, live, needsMigration, clientId, account]);

  useEffect(() => {
    if (!dirty && busy !== "create") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);

  const leave = () => !dirty || window.confirm("You have text changes that are not saved. Leave them?");

  async function run(kind: string, work: () => Promise<string>) {
    setBusy(kind); setNote(null);
    try {
      const said = await work();
      if (current.current === clientId && said) setNote({ ok: true, text: said });
    } catch (e) {
      if (current.current !== clientId) return;
      if (e instanceof ApiError && e.brief) keep(e.brief);
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }
  const send = async (body: Record<string, unknown>): Promise<ProductBrief> => {
    const r = await api("/api/meta/briefs", { ...body, id: openId, clientId });
    if (current.current === clientId) keep(r.brief);
    return r.brief;
  };

  const importText = () => run("import", async () => {
    const r = await api("/api/meta/briefs", { kind: "import", text, clientId });
    if (current.current !== clientId) return "";
    keep(r.brief); show(r.brief);
    if (!campaigns) loadCampaigns();
    return r.usedAi ? "Brief read by Haiku and saved. Check the numbers and dates below." : "Brief saved. Now choose the Page and add the videos.";
  });

  const saveTexts = async () => {
    const b = await send({ kind: "save-plan", plan });
    setPlan(planOf(b)); setDirty(false);
  };

  const setup = (accountId: string, pageId: string) => run("setup", async () => { await send({ kind: "setup", accountId, pageId }); return ""; });

  // Attaching a file changes only that ad's media, so unsaved text edits stay on the screen.
  const attach = (adName: string, body: Record<string, unknown>) => run(`media:${adName}`, async () => {
    const b = await send({ kind: "media", adName, ...body });
    const media = b.plan?.ads.find((a) => a.name === adName)?.media ?? null;
    setPlan((p) => p && { ...p, ads: p.ads.map((a) => (a.name === adName ? { ...a, media } : a)) });
    return media?.kind === "video" && !body.reuse ? `Video added to "${adName}". Meta needs a minute or two to process it.` : `Added to "${adName}".`;
  });

  const upload = (adName: string, file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_MB * 1048576) return setNote({ ok: false, text: `"${file.name}" is ${Math.round(file.size / 1048576)} MB. The limit is ${MAX_MB} MB, so compress it first.` });
    if (!/^(video\/(mp4|quicktime)|image\/(jpeg|png))$/.test(file.type)) return setNote({ ok: false, text: "Use an MP4 or MOV video, or a JPG or PNG image." });
    setBusy(`media:${adName}`); setNote(null);
    const store = createClient().storage.from("social-media");
    const path = `${clientId}/ads/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60)}`;
    store.upload(path, file, { contentType: file.type, upsert: false }).then(
      ({ error }) => {
        if (!error) return attach(adName, { url: store.getPublicUrl(path).data.publicUrl, fileName: file.name });
        setBusy(""); setNote({ ok: false, text: `Upload failed: ${error.message}` });
      },
      (e) => { setBusy(""); setNote({ ok: false, text: `Upload failed: ${(e as Error).message}` }); }
    );
  };

  const create = () => {
    if (!brief || !plan) return;
    if (!window.confirm(`${started ? "Continue creating" : "Create"} "${fullName(brief)}" in Meta?\n\n1 campaign, 1 ad set (${formatIDR(Number(brief.daily_budget_idr))} a day) and ${plan.ads.length} ads.\n\nThe campaign is created PAUSED. It spends nothing until you switch it on.`)) return;
    run("create", async () => {
      if (dirty) await saveTexts();
      await send({ kind: "create" });
      loadCampaigns();
      return "The campaign is in Meta, paused. Check it in Ads Manager, then switch it on there or in the Campaigns tab.";
    });
  };

  const remove = () => {
    if (!brief || !window.confirm(`Delete the brief "${brief.name}" here? This cannot be undone.${started ? " The campaign in Meta stays as it is." : ""}`)) return;
    run("delete", async () => {
      await api(`/api/meta/briefs?${new URLSearchParams({ id: brief.id, clientId })}`, undefined, "DELETE");
      const rest = briefs.filter((b) => b.id !== brief.id);
      if (current.current === clientId) { setBriefs(rest); show(rest.at(-1) ?? null); }
      return "Brief deleted.";
    });
  };

  const assign = (campaignId: string, id: string) => run("campaign", async () => {
    await api("/api/meta/briefs", { kind: "campaign", campaignId, id, clientId });
    await loadCampaigns();
    return "Saved. Ad Doctor now uses this brief's target for that campaign.";
  });

  const editAd = (i: number, change: Partial<PlanAd>) => {
    setPlan((p) => p && { ...p, ads: p.ads.map((a, n) => (n === i ? { ...a, ...change } : a)) });
    setDirty(true);
  };

  if (ws.loading || loading) return <div className="flex items-center gap-2 p-6 text-xs text-slate-400"><Loader2 size={14} className="animate-spin" /> Loading briefs…</div>;
  if (!clientId) return <div className="glass-panel p-6 text-sm text-slate-400">Choose a workspace in the sidebar first.</div>;

  // The client's own budget limits are checked on the server, when the button is pressed.
  const problems = brief && plan ? createProblems({ ...brief, plan }, { monthly: 0, maxDaily: 0, budget: null }) : [];
  const s = brief?.setup ?? {};
  const settings: [string, string][] = brief && t && plan
    ? [
        ["Campaign name", fullName(brief)],
        ["Goal", "WhatsApp conversations"],
        ["Daily budget", `${formatIDR(Number(brief.daily_budget_idr))}, in one ad set`],
        ["Dates", `${s.start || "As soon as you switch it on"} to ${s.end || "no end date"}`],
        ["Audience", `${plan.audience.locations}, age ${plan.audience.age_min} to ${plan.audience.age_max}. Meta may go wider when that finds more chats.`],
        ["Target per chat", `${formatIDR(t.target)} (break-even ${formatIDR(t.breakEven)})`],
        [`Expected in ${t.month.days} day${t.month.days === 1 ? "" : "s"}`, `About ${formatNumber(t.month.results)} chats and ${formatNumber(t.month.sales)} sales, ${formatIDR(t.month.profit)} profit after ads`],
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {briefs.map((b) => (
          <button
            key={b.id} type="button" disabled={!!busy}
            onClick={() => b.id !== openId && leave() && (setNote(null), show(b))}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${b.id === openId ? "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/35" : "bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]"}`}
          >
            {b.created?.done_at && <CheckCircle2 size={13} className="text-emerald-400" />} {b.name}
          </button>
        ))}
        {openId && <button type="button" disabled={!!busy} onClick={() => leave() && (setNote(null), show(null))} className={ghost}><Plus size={13} /> New brief</button>}
      </div>

      {needsMigration && (
        <div className="glass-panel flex items-start gap-3 p-4 text-xs text-amber-200">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-400" />
          <span>Run <strong>supabase/migrations/0054_campaign_brief.sql</strong> in the Supabase SQL Editor to use Campaign Brief.</span>
        </div>
      )}
      {note && <div role="status" className={`rounded-xl px-4 py-3 text-xs ${note.ok ? "bg-emerald-500/10 text-emerald-200" : "bg-rose-500/10 text-rose-200"}`}>{note.text}</div>}

      {!brief && (
        <section className="glass-panel p-5">
          <h2 className="text-sm font-black text-white">Paste your Campaign Brief</h2>
          <p className="mt-1 text-xs text-slate-500">Write the brief in a chat with Claude, then paste the whole answer here.</p>
          <textarea aria-label="Campaign Brief" value={text} rows={12} onChange={(e) => setText(e.target.value)} className={`${inputCls} mt-4 resize-y font-mono`} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={importText} disabled={!!busy || needsMigration || text.trim().length < 30} className={primary}>
              {busy === "import" ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} {busy === "import" ? "Reading…" : "Read and save"}
            </button>
            <CopyButton text={GUIDE} label="Copy the template for AI" className={ghost} />
          </div>
          <p className="mt-3 text-[11px] text-slate-500">New chat? Paste the template there first. Any model can fill it in, Haiku too.</p>
        </section>
      )}

      {brief && plan && (
        <>
          <section className="glass-panel p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-black text-white">{brief.name}</h2>
              <button type="button" onClick={remove} disabled={!!busy} className={`${ghost} ml-auto text-rose-300`}><Trash2 size={13} /> Delete</button>
            </div>
            <dl className="mt-4 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-[140px_1fr]">
              {settings.map(([k, v]) => (
                <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd className="mb-1 text-slate-200">{v}</dd></div>
              ))}
            </dl>
            {t?.losesMoney && <p className="mt-3 text-xs text-rose-300">The target is above break-even, so these ads would lose money.</p>}
            {t?.budget === "low" && <p className="mt-3 text-xs text-amber-300">This budget buys fewer than 3 chats a day, so Meta can hardly learn.</p>}
            {!started && <p className="mt-3 text-[11px] text-slate-500">To change the numbers, dates or audience, paste the brief again with the same name.</p>}
          </section>

          {!live && (
            <section className="glass-panel p-5">
              <h2 className="text-sm font-black text-white">Where the ads run</h2>
              {optionsError ? <p className="mt-3 text-xs text-rose-300">{optionsError}</p>
                : !options ? <p className="mt-3 flex items-center gap-2 text-xs text-slate-400"><Loader2 size={13} className="animate-spin" /> Loading your ad accounts and Pages…</p>
                : options.accounts.length === 0 ? <p className="mt-3 text-xs text-amber-300">No ad account is linked to {clientName}. Link one in Connections &gt; Meta Business.</p>
                : (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <span className="mb-1 block text-xs font-semibold text-slate-300">Ad account</span>
                      <CustomSelect value={account} placeholder="Choose the ad account" onChange={(v) => !busy && !started && setup(v, s.page_id || options.pageId)} options={options.accounts.map((a) => ({ value: a.id, label: a.name }))} />
                    </div>
                    <div>
                      <span className="mb-1 block text-xs font-semibold text-slate-300">Facebook Page</span>
                      <CustomSelect value={s.page_id ?? ""} placeholder="Choose the Page" onChange={(v) => !busy && !started && setup(account || options.accountId, v)} options={options.pages.map((p) => ({ value: p.id, label: `${p.name}${p.instagram ? ` (@${p.instagram.username})` : ""}${p.id === options.pageId ? " · used before" : ""}` }))} />
                    </div>
                    <p className="text-[11px] text-slate-500 sm:col-span-2">Chats go to the WhatsApp number connected to this Page. {s.page_id && !s.instagram_id ? "This Page has no Instagram account, so Instagram shows the Page's name." : ""}</p>
                  </div>
                )}
            </section>
          )}

          <section className="glass-panel p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-black text-white">Ads</h2>
              {!live && <button type="button" onClick={() => run("save-plan", async () => { await saveTexts(); return "Texts saved."; })} disabled={!!busy || !dirty} className={`${ghost} ml-auto`}><Save size={13} /> Save texts</button>}
            </div>
            <div className="mt-4 space-y-4">
              {plan.ads.map((a, i) => {
                const unknown = unknownNumbers(adCopy(a), { ...brief, price_idr: Number(brief.price_idr) });
                const same = options?.library.find((l) => l.name.toLowerCase() === a.reuse_ad.toLowerCase());
                const working = busy === `media:${a.name}`;
                return (
                  <div key={a.name} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                    <h3 className="text-sm font-bold text-white">{a.name}</h3>
                    {a.angle && <p className="mt-1 text-xs text-slate-400">{a.angle}</p>}
                    {unknown.length > 0 && <p className="mt-2 text-xs text-amber-300">Check before you use it: {unknown.join(", ")} {unknown.length > 1 ? "are" : "is"} not in your facts.</p>}

                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                      {a.media ? (
                        <span className="inline-flex max-w-full items-center gap-1.5 truncate text-emerald-300">{a.media.kind === "video" ? <Film size={13} /> : <ImageIcon size={13} />} {a.media.label}</span>
                      ) : <span className="text-amber-300">No video or image yet</span>}
                      {!live && account && (
                        <>
                          {same && a.media?.id !== same.media.id && (
                            <button type="button" disabled={!!busy} onClick={() => attach(a.name, { reuse: same.media })} className={primary}>Use the {same.media.kind} of “{same.name}”</button>
                          )}
                          <label className={`${ghost} ${busy ? "pointer-events-none opacity-40" : "cursor-pointer"}`}>
                            {working ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} {working ? "Adding…" : a.media ? "Replace" : "Upload"}
                            <input type="file" accept="video/mp4,video/quicktime,image/jpeg,image/png" className="sr-only" disabled={!!busy} onChange={(e) => { upload(a.name, e.target.files?.[0]); e.target.value = ""; }} />
                          </label>
                          {(options?.library.length ?? 0) > 0 && (
                            <div className="w-52"><CustomSelect size="sm" value="" placeholder="Use from an old ad" onChange={(v) => { const l = options!.library[Number(v)]; if (l && !busy) attach(a.name, { reuse: l.media }); }} options={options!.library.map((l, n) => ({ value: String(n), label: l.name }))} /></div>
                          )}
                        </>
                      )}
                    </div>
                    {!live && a.reuse_ad && !a.media && options && account && !same && <p className="mt-2 text-xs text-slate-400">The brief asks for the video of “{a.reuse_ad}”, but this ad account has no ad with that name.</p>}

                    <div className="mt-3 grid gap-4 lg:grid-cols-2">
                      <div className="space-y-3">
                        <Editable locked={live} label="Headline" value={a.headline} onChange={(v) => editAd(i, { headline: v })} />
                        <Editable locked={live} label="Primary text" value={a.primary_text} rows={10} onChange={(v) => editAd(i, { primary_text: v })} />
                      </div>
                      <div className="space-y-3">
                        <Editable locked={live} label="Say in the first 3 seconds" value={a.hook_say} rows={2} onChange={(v) => editAd(i, { hook_say: v })} />
                        <Editable locked={live} label="Text on screen" value={a.hook_screen} onChange={(v) => editAd(i, { hook_screen: v })} />
                        <Editable locked={live} label="Rest of the video" value={a.script} rows={4} onChange={(v) => editAd(i, { script: v })} />
                        {a.filming && <p className="text-xs text-slate-400"><strong className="text-slate-300">What to film:</strong> {a.filming}</p>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {plan.whatsapp && (
              <div className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                <h3 className="text-sm font-bold text-white">WhatsApp messages</h3>
                <p className="mb-3 mt-1 text-xs text-slate-500">The first two go into the ad. The other two are for your team.</p>
                <div className="grid gap-4 lg:grid-cols-2">
                  {([["greeting", "Greeting when the chat opens", 2], ["ready_message", "Customer's ready-made message", 2], ["first_reply", "Your first reply", 5], ["follow_up", "If they go quiet, the next day", 5]] as const).map(([k, label, rows]) => (
                    <Editable key={k} locked={live} label={label} rows={rows} value={plan.whatsapp![k]} onChange={(v) => { setPlan((p) => p && p.whatsapp && { ...p, whatsapp: { ...p.whatsapp, [k]: v } }); setDirty(true); }} />
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="glass-panel p-5">
            {live ? (
              <>
                <h2 className="flex items-center gap-2 text-sm font-black text-white"><CheckCircle2 size={15} className="text-emerald-400" /> In Meta since {new Date(brief.created.done_at!).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</h2>
                <p className="mt-1 text-xs text-slate-400">Created by {brief.approved_by}. It was created paused: check every ad in Ads Manager before you switch it on.</p>
              </>
            ) : (
              <>
                <h2 className="text-sm font-black text-white">Create in Meta</h2>
                {problems.length > 0 ? (
                  <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-amber-200">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
                ) : <p className="mt-1 text-xs text-slate-400">Everything is ready. The campaign is created paused, so it spends nothing until you switch it on.</p>}
                <button type="button" onClick={create} disabled={!!busy || needsMigration || problems.length > 0} className={`${primary} mt-4`}>
                  {busy === "create" ? <Loader2 size={13} className="animate-spin" /> : <Rocket size={13} />}
                  {busy === "create" ? "Creating, keep this page open…" : started ? "Continue creating" : "Create campaign, paused"}
                </button>
              </>
            )}
            {(brief.created?.notes?.length ?? 0) > 0 && <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-amber-200">{brief.created.notes!.map((n) => <li key={n}>{n}</li>)}</ul>}
            {started && (
              <a href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?${new URLSearchParams({ act: account, selected_campaign_ids: brief.created.campaign_id! })}`} target="_blank" rel="noreferrer" className={`${ghost} mt-4`}>
                <ExternalLink size={13} /> Open in Ads Manager
              </a>
            )}
          </section>
        </>
      )}

      {briefs.length > 0 && (
        <section className="glass-panel p-5">
          <h2 className="text-sm font-black text-white">Which brief belongs to each campaign?</h2>
          <p className="mt-1 text-xs text-slate-500">Ad Doctor judges a campaign on its brief&apos;s target. Without a brief, it uses the workspace target.</p>
          {campaignError ? <p className="mt-3 text-xs text-rose-300">{campaignError}</p>
            : !campaigns ? <p className="mt-3 flex items-center gap-2 text-xs text-slate-400"><Loader2 size={13} className="animate-spin" /> Loading campaigns…</p>
            : campaigns.length === 0 ? <p className="mt-3 text-xs text-slate-400">This workspace has no campaigns in Meta yet.</p>
            : (
              <ul className="mt-3 divide-y divide-white/[0.06]">
                {campaigns.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-2.5 text-xs">
                    <span className="min-w-0 flex-1 truncate text-slate-200" title={c.name}>{c.name}</span>
                    <span className={c.status === "ACTIVE" ? "text-emerald-300" : "text-slate-500"}>{c.status === "ACTIVE" ? "On" : "Off"}</span>
                    <div className="w-52"><CustomSelect size="sm" value={c.briefId ?? ""} onChange={(v) => !busy && assign(c.id, v)} options={[{ value: "", label: "No brief" }, ...briefs.map((b) => ({ value: b.id, label: b.name }))]} /></div>
                  </li>
                ))}
              </ul>
            )}
        </section>
      )}
    </div>
  );
}
