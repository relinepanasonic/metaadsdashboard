"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, CheckCircle2, Film, FolderDown, ImageIcon, Loader2, X } from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import type { SchedOptions } from "./PostComposer";
import { accountBlock, PLATFORM_LABEL, PLATFORMS, platformBlock, type Platform } from "@/lib/services/scheduler";

interface DriveFileRow {
  id: string;
  name: string;
  mimeType: string;
  kind: "video" | "image";
  size: number;
  thumbnailLink: string | null;
  tooLarge: boolean;
}

const WIB = "+07:00";

function tomorrowWibDate(): string {
  const d = new Date(Date.now() + 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
}

function cleanCaptionFromFile(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").replace(/^\d+[\s._-]+/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : "";
}

function slotIso(startDate: string, time: string, offsetDays: number): string {
  const base = new Date(`${startDate}T${time}:00${WIB}`);
  return new Date(base.getTime() + offsetDays * 86_400_000).toISOString();
}

function slotLabel(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }) + " WIB";
}

export default function DriveFolderImport({
  options,
  onClose,
  onDone,
}: {
  options: SchedOptions;
  onClose: () => void;
  onDone: () => void;
}) {
  const workspace = useWorkspace();
  const clientId =
    (options.clients.some((c) => c.id === workspace.workspaceId) ? workspace.workspaceId : options.clients[0]?.id) ?? "";
  const client = options.clients.find((c) => c.id === clientId);
  const accounts = client?.accounts ?? [];

  const [folderInput, setFolderInput] = useState("");
  const [loadingFolder, setLoadingFolder] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [files, setFiles] = useState<DriveFileRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [captions, setCaptions] = useState<Record<string, string>>({});

  // Schedule settings
  const [startDate, setStartDate] = useState(tomorrowWibDate);
  const [time, setTime] = useState("18:00");
  const [everyDays, setEveryDays] = useState(1);
  const [status, setStatus] = useState<"draft" | "scheduled">("draft");
  const [pickedAccounts, setPickedAccounts] = useState<Set<string>>(new Set());

  // Import progress
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; current: string }>({ done: 0, total: 0, current: "" });
  const [results, setResults] = useState<Record<string, { ok: boolean; error?: string }>>({});
  const [error, setError] = useState("");

  const byPlatform = useMemo(
    () => PLATFORMS.map((p) => ({ platform: p, list: accounts.filter((a) => a.platform === p) })).filter((g) => g.list.length > 0),
    [accounts]
  );

  const targets = accounts
    .filter((a) => pickedAccounts.has(`${a.platform}|${a.handle ?? ""}`))
    .map((a) => ({ platform: a.platform as Platform, handle: a.handle, externalId: a.externalId }));

  const chosenFiles = useMemo(() => files.filter((f) => selectedIds.has(f.id) && !f.tooLarge), [files, selectedIds]);

  async function loadFolder() {
    if (!folderInput.trim()) return;
    setLoadingFolder(true);
    setError("");
    setFiles([]);
    setResults({});
    try {
      const res = await fetch(`/api/scheduler/drive-import?folder=${encodeURIComponent(folderInput.trim())}`, { cache: "no-store" }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || "Could not open folder.");
      const list = (res.files ?? []) as DriveFileRow[];
      setFolderName(res.folderName || "Google Drive Folder");
      setFiles(list);
      const validIds = list.filter((f) => !f.tooLarge).map((f) => f.id);
      setSelectedIds(new Set(validIds));
      const initCaps: Record<string, string> = {};
      for (const f of list) initCaps[f.id] = cleanCaptionFromFile(f.name);
      setCaptions(initCaps);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingFolder(false);
    }
  }

  function toggleFile(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAccount(platform: string, handle: string | null) {
    const key = `${platform}|${handle ?? ""}`;
    setPickedAccounts((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function runImport() {
    if (chosenFiles.length === 0) return;
    if (status === "scheduled" && targets.length === 0) {
      setError("Pick at least one account to schedule posts (or switch Save as to Drafts).");
      return;
    }

    setImporting(true);
    setError("");
    setResults({});
    setProgress({ done: 0, total: chosenFiles.length, current: "" });

    let okCount = 0;
    for (let i = 0; i < chosenFiles.length; i++) {
      const f = chosenFiles[i];
      setProgress({ done: i, total: chosenFiles.length, current: f.name });
      const scheduledAt = slotIso(startDate, time, i * everyDays);
      try {
        const res = await fetch("/api/scheduler/drive-import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileId: f.id,
            fileName: f.name,
            mimeType: f.mimeType,
            kind: f.kind,
            clientId,
            caption: captions[f.id] ?? "",
            scheduledAt,
            status,
            targets,
          }),
        }).then((r) => r.json());
        if (!res.ok) throw new Error(res.error || "Failed");
        okCount++;
        setResults((prev) => ({ ...prev, [f.id]: { ok: true } }));
      } catch (e) {
        setResults((prev) => ({ ...prev, [f.id]: { ok: false, error: (e as Error).message } }));
      }
      setProgress({ done: i + 1, total: chosenFiles.length, current: f.name });
    }

    setImporting(false);
    if (okCount > 0) onDone();
  }

  const labelCls = "mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500";
  const inputCls =
    "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";

  return createPortal(
    <div
      className="fixed inset-0 z-[9998] flex items-start justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-8"
      onMouseDown={(e) => !importing && e.target === e.currentTarget && onClose()}
    >
      <div className="relative w-full max-w-[820px] rounded-2xl border border-white/[0.12] bg-[#0e1420] p-4 shadow-2xl sm:p-6" role="dialog" aria-modal="true">
        {!importing && (
          <button onClick={onClose} className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white" aria-label="Close">
            <X size={18} />
          </button>
        )}

        <div className="flex items-center gap-2.5">
          <FolderDown size={18} className="text-cyan-400" />
          <div>
            <h2 className="text-base font-black text-white">Bulk Import from Google Drive Folder</h2>
            <p className="text-[11px] text-slate-400">
              Workspace: <strong className="text-cyan-300">{client?.name ?? workspace.workspace?.name ?? "—"}</strong> · Copies videos/photos directly from Drive to Scheduler.
            </p>
          </div>
        </div>

        {/* Step 1: Folder URL */}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={folderInput}
            onChange={(e) => setFolderInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && loadFolder()}
            placeholder="Paste Google Drive folder link (https://drive.google.com/drive/folders/...)"
            disabled={importing}
            className={`${inputCls} flex-1`}
          />
          <button
            type="button"
            onClick={loadFolder}
            disabled={loadingFolder || importing || !folderInput.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-cyan-500/20 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
            style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.35)" }}
          >
            {loadingFolder ? <Loader2 size={13} className="animate-spin" /> : <FolderDown size={13} />}
            {loadingFolder ? "Scanning…" : "Load Files"}
          </button>
        </div>

        {error && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <AlertCircle size={14} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Step 2: Files + Schedule Settings */}
        {files.length > 0 && (
          <div className="mt-5 flex flex-col gap-5">
            {/* Schedule Pattern */}
            <div className="grid gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 sm:grid-cols-4">
              <div>
                <span className={labelCls}>Start Date (WIB)</span>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} disabled={importing} className={inputCls} />
              </div>
              <div>
                <span className={labelCls}>Post Time (WIB)</span>
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={importing} className={inputCls} />
              </div>
              <div>
                <span className={labelCls}>Spacing</span>
                <select value={everyDays} onChange={(e) => setEveryDays(Number(e.target.value))} disabled={importing} className={inputCls}>
                  <option value={1}>Every day (1/day)</option>
                  <option value={2}>Every 2 days</option>
                  <option value={3}>Every 3 days</option>
                  <option value={7}>Weekly (every 7 days)</option>
                </select>
              </div>
              <div>
                <span className={labelCls}>Save As</span>
                <select value={status} onChange={(e) => setStatus(e.target.value as "draft" | "scheduled")} disabled={importing} className={inputCls}>
                  <option value="draft">Drafts (review first)</option>
                  <option value="scheduled">Scheduled (auto-post)</option>
                </select>
              </div>
            </div>

            {/* Destination Accounts */}
            <div>
              <span className={labelCls}>Destination Accounts ({targets.length} selected)</span>
              {byPlatform.length === 0 ? (
                <p className="text-xs text-amber-300">No social accounts linked to this workspace yet. You can still import as Drafts.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {byPlatform.flatMap((g) =>
                    g.list.map((a) => {
                      const key = `${a.platform}|${a.handle ?? ""}`;
                      const picked = pickedAccounts.has(key);
                      const blocked = platformBlock(a.platform as Platform, "reel") || accountBlock(a.platform as Platform, a.handle);
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={Boolean(blocked) || importing}
                          onClick={() => toggleAccount(a.platform, a.handle)}
                          title={blocked ?? undefined}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-all disabled:opacity-35 ${
                            picked ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50" : "bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]"
                          }`}
                        >
                          {picked && <Check size={11} />}
                          {PLATFORM_LABEL[a.platform as Platform]} {a.handle ?? ""}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* File Queue */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className={labelCls}>
                  {folderName} · {chosenFiles.length} of {files.length} selected
                </span>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() =>
                    setSelectedIds(
                      selectedIds.size === files.filter((f) => !f.tooLarge).length
                        ? new Set()
                        : new Set(files.filter((f) => !f.tooLarge).map((f) => f.id))
                    )
                  }
                  className="text-[11px] font-semibold text-cyan-300 hover:underline"
                >
                  {selectedIds.size === files.filter((f) => !f.tooLarge).length ? "Unselect all" : "Select all"}
                </button>
              </div>

              <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
                {files.map((f) => {
                  const checked = selectedIds.has(f.id);
                  const orderIdx = chosenFiles.findIndex((c) => c.id === f.id);
                  const res = results[f.id];
                  return (
                    <div
                      key={f.id}
                      className={`flex items-center gap-3 rounded-xl border p-2.5 ${
                        res?.ok
                          ? "border-emerald-500/30 bg-emerald-500/[0.06]"
                          : res?.error
                            ? "border-rose-500/30 bg-rose-500/[0.06]"
                            : "border-white/[0.07] bg-white/[0.02]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={f.tooLarge || importing}
                        onChange={() => toggleFile(f.id)}
                        className="h-4 w-4 shrink-0 accent-cyan-400"
                      />
                      <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/[0.05]">
                        {f.thumbnailLink ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={f.thumbnailLink} alt="" className="h-full w-full object-cover" />
                        ) : f.kind === "video" ? (
                          <Film size={15} className="text-slate-400" />
                        ) : (
                          <ImageIcon size={15} className="text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="truncate font-semibold text-slate-200">{f.name}</span>
                          <span className="text-[10px] text-slate-500">{(f.size / 1048576).toFixed(1)} MB</span>
                          {f.tooLarge && <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">Over 50 MB</span>}
                          {orderIdx >= 0 && (
                            <span className="ml-auto text-[10px] font-semibold text-cyan-300">
                              {slotLabel(slotIso(startDate, time, orderIdx * everyDays))}
                            </span>
                          )}
                        </div>
                        <input
                          value={captions[f.id] ?? ""}
                          onChange={(e) => setCaptions((prev) => ({ ...prev, [f.id]: e.target.value }))}
                          disabled={importing || f.tooLarge}
                          placeholder="Caption (first line = YouTube title)"
                          className="mt-1.5 w-full rounded border border-white/[0.08] bg-[#0b0e14] px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-cyan-500/40 focus:outline-none"
                        />
                        {res?.error && <div className="mt-1 text-[11px] text-rose-300">{res.error}</div>}
                      </div>
                      {res?.ok && <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Progress & Footer */}
            {importing && (
              <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/[0.06] px-3.5 py-2.5 text-xs text-cyan-200">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 size={13} className="animate-spin" />
                    Importing {progress.done + 1 <= progress.total ? progress.done + 1 : progress.total} of {progress.total}: <b>{progress.current}</b>
                  </span>
                  <span>{Math.round((progress.done / Math.max(1, progress.total)) * 100)}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-cyan-400 transition-all"
                    style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-white/[0.07] pt-3">
              <button type="button" onClick={onClose} disabled={importing} className="rounded-lg px-4 py-2 text-xs text-slate-400 hover:text-white disabled:opacity-40">
                Close
              </button>
              <button
                type="button"
                onClick={runImport}
                disabled={importing || chosenFiles.length === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-cyan-500/20 px-5 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
                style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.4)" }}
              >
                {importing ? <Loader2 size={14} className="animate-spin" /> : <FolderDown size={14} />}
                {importing ? "Importing…" : `Import ${chosenFiles.length} as ${status === "draft" ? "Drafts" : "Scheduled"}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
