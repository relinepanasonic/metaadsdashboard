"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, RefreshCw, Search } from "lucide-react";
import PagePlaceholder from "./PagePlaceholder";
import CustomSelect, { type SelectOption } from "./CustomSelect";

interface AdAccount {
  id: string;
  name: string;
  business: string;
  currency: string;
  active: boolean;
  mode: "client" | "shared" | "ignore" | null;
  clientId: string | null;
  used: boolean;
}
interface Page {
  id: string;
  name: string;
  instagram: { id: string; username: string } | null;
  clientId: string | null;
  instagramClientId: string | null;
}
interface Data {
  needsMigration: boolean;
  clients: { id: string; name: string }[];
  adAccounts: AdAccount[];
  pages: Page[];
  adError: string;
  pageError: string;
}

const NewBadge = () => <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">New</span>;

const pageIsNew = (p: Page) => !p.clientId || Boolean(p.instagram && !p.instagramClientId);

async function call(url: string, body?: object): Promise<{ ok: boolean; error?: string } & Partial<Data>> {
  return fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" })
    .then((r) => r.json())
    .catch(() => ({ ok: false, error: "Request failed. Check your connection and try again." }));
}

export default function MetaBusiness() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");
  const [query, setQuery] = useState("");
  const [onlyNew, setOnlyNew] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await call("/api/meta/business");
    setLoading(false);
    if (!res.ok) return setError(res.error ?? "Could not load Meta Business");
    setError("");
    setData(res as unknown as Data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const clientOptions = useMemo<SelectOption[]>(() => (data?.clients ?? []).map((c) => ({ value: c.id, label: c.name })), [data]);
  const clientName = (id: string | null) => data?.clients.find((c) => c.id === id)?.name ?? "";

  async function linkAd(a: AdAccount, value: string) {
    setSaving(a.id);
    setError("");
    const mode = value === "" || value === "shared" || value === "ignore" ? value : "client";
    const res = await call("/api/meta/business", { adAccountId: a.id, mode, clientId: mode === "client" ? value : undefined });
    if (!res.ok) setError(`${a.name}: ${res.error}`);
    else await load();
    setSaving("");
  }

  // Links the Page and its Instagram account together, leaving alone whichever is already linked.
  async function linkPage(p: Page, clientId: string) {
    setSaving(p.id);
    const errors: string[] = [];
    const jobs = [
      !p.clientId && { platform: "facebook", externalId: p.id, handle: p.name },
      p.instagram && !p.instagramClientId && { platform: "instagram", externalId: p.instagram.id, handle: p.instagram.username ? `@${p.instagram.username}` : "" },
    ];
    for (const job of jobs) {
      if (!job) continue;
      const res = await call("/api/social/accounts", { clientId, ...job });
      if (!res.ok) errors.push(`${job.handle || job.externalId}: ${res.error}`);
    }
    await load();
    if (errors.length) setError(errors.join(" · "));
    setSaving("");
  }

  const q = query.trim().toLowerCase();
  const ads = (data?.adAccounts ?? []).filter((a) => (!onlyNew || !a.mode) && (!q || `${a.name} ${a.business} ${a.id}`.toLowerCase().includes(q)));
  const pages = (data?.pages ?? []).filter((p) => (!onlyNew || pageIsNew(p)) && (!q || `${p.name} ${p.instagram?.username ?? ""} ${p.id}`.toLowerCase().includes(q)));
  const newCount = (data?.adAccounts ?? []).filter((a) => !a.mode).length + (data?.pages ?? []).filter(pageIsNew).length;
  const empty = (list: unknown[]) => (list.length ? "Nothing matches your filter." : "The Meta token can't see any yet.");

  return (
    <PagePlaceholder icon={Building2} title="Meta Business" subtitle="Choose the client for every ad account, Page and Instagram account">
      <Link href="/connections" className="mb-4 inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-300">
        <ArrowLeft size={13} /> Connections
      </Link>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2">
          <Search size={13} className="text-slate-500" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or ID" aria-label="Search name or ID" className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none" />
        </label>
        <button type="button" aria-pressed={onlyNew} onClick={() => setOnlyNew((v) => !v)} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${onlyNew ? "border-amber-400/40 bg-amber-500/15 text-amber-300" : "border-white/[0.12] text-slate-300 hover:border-white/[0.25]"}`}>
          New only ({newCount})
        </button>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-2 text-xs font-semibold text-slate-300 hover:border-white/[0.25] disabled:opacity-50">
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {error && <p role="alert" className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>}
      {data?.needsMigration && (
        <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          To link ad accounts, first run <b>0051_meta_ad_account_links.sql</b> in the Supabase SQL Editor. Pages and Instagram already work.
        </p>
      )}
      {!data && loading && <p className="text-xs text-slate-500">Loading from Meta…</p>}

      {data && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <section className="glass-panel p-4">
            <h2 className="text-sm font-bold text-slate-100">Ad accounts ({data.adAccounts.length})</h2>
            <p className="mb-3 mt-1 text-[11px] text-slate-500">
              With a client chosen, every campaign in the account counts for that client. Use Shared when several clients run ads in it: campaigns then go by name.
            </p>
            {data.adError && <p className="mb-2 text-xs text-rose-300">Meta: {data.adError}</p>}
            {ads.length === 0 && !data.adError && <p className="text-xs text-slate-500">{empty(data.adAccounts)}</p>}
            <ul className="divide-y divide-white/[0.06]">
              {ads.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1 basis-48">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-100"><span className="truncate">{a.name}</span>{!a.mode && <NewBadge />}</div>
                    <div className="text-[11px] text-slate-500">{[a.business, a.id, a.active ? "" : "not active in Meta"].filter(Boolean).join(" · ")}</div>
                    {a.currency !== "IDR" && <div className="text-[11px] text-amber-300">In {a.currency || "an unknown currency"}: left out, because totals are in Rupiah.</div>}
                  </div>
                  <div className={`w-48 ${saving || data.needsMigration ? "pointer-events-none opacity-50" : ""}`}>
                    <CustomSelect
                      size="sm"
                      value={a.mode === "client" ? a.clientId ?? "" : a.mode ?? ""}
                      placeholder={saving === a.id ? "Saving…" : "Choose client"}
                      options={[...(a.mode ? [{ value: "", label: "Not linked" }] : []), { value: "shared", label: "Shared by several clients" }, { value: "ignore", label: "Don't use" }, ...clientOptions]}
                      onChange={(v) => void linkAd(a, v)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="glass-panel p-4">
            <h2 className="text-sm font-bold text-slate-100">Pages and Instagram ({data.pages.length})</h2>
            <p className="mb-3 mt-1 text-[11px] text-slate-500">
              Choosing a client links the Page and its Instagram together. To move or unlink one, use <Link href="/clients" className="text-cyan-300 hover:underline">Clients</Link>.
            </p>
            {data.pageError && <p className="mb-2 text-xs text-rose-300">Meta: {data.pageError}</p>}
            {pages.length === 0 && !data.pageError && <p className="text-xs text-slate-500">{empty(data.pages)}</p>}
            <ul className="divide-y divide-white/[0.06]">
              {pages.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1 basis-48">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-100"><span className="truncate">{p.name}</span>{pageIsNew(p) && <NewBadge />}</div>
                    <div className="text-[11px] text-slate-500">
                      Page: {clientName(p.clientId) || "not linked"}
                      {p.instagram ? ` · @${p.instagram.username || p.instagram.id}: ${clientName(p.instagramClientId) || "not linked"}` : " · no Instagram connected"}
                    </div>
                  </div>
                  {pageIsNew(p) && (
                    <div className={`w-48 ${saving ? "pointer-events-none opacity-50" : ""}`}>
                      <CustomSelect size="sm" value="" placeholder={saving === p.id ? "Saving…" : "Choose client"} options={clientOptions} onChange={(v) => void linkPage(p, v)} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <p className="mt-5 text-[11px] text-slate-500">
        Missing a client? In Meta Business Settings, assign their ad account, Page and Instagram to the System User this app uses, then press Refresh. The client itself is added under <Link href="/clients" className="text-cyan-300 hover:underline">Clients</Link>.
      </p>
    </PagePlaceholder>
  );
}
