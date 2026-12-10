"use client";

import { useEffect, useMemo, useState } from "react";
import {
  UserPlus, Copy, Ban, RotateCcw, KeyRound, Check, Loader2, ShieldCheck, Megaphone,
  UserRound as ClientIcon, Building2, Mail, Pencil, Trash2, X, Crown,
} from "lucide-react";
import CustomSelect from "./CustomSelect";
import type { MetaAccount } from "@/lib/services/types";
import { ROLE_LABEL, ROLE_SUMMARY, canManageRole, invitableRoles, isRole, type Role } from "@/lib/auth/roles";

interface ClientDetail {
  name: string;
  pic: string | null;
  contact_email: string | null;
}

interface AppUserRow {
  id: string;
  username: string;
  email: string;
  role: Role;
  client_name: string | null;
  adAccountIds: string[];
  created_at: string;
}
interface InviteRow {
  token: string;
  role: "superadmin" | "advertiser" | "client";
  client_name: string | null;
  ad_account_ids: string[] | null;
  label: string | null;
  status: "pending" | "completed" | "revoked";
  created_at: string;
  expires_at: string;
}

const ROLE_BADGE: Record<string, { icon: typeof ShieldCheck; cls: string }> = {
  founder: { icon: Crown, cls: "bg-amber-500/15 text-amber-300" },
  superadmin: { icon: ShieldCheck, cls: "bg-violet-500/15 text-violet-300" },
  advertiser: { icon: Megaphone, cls: "bg-cyan-500/15 text-cyan-300" },
  client: { icon: ClientIcon, cls: "bg-emerald-500/15 text-emerald-300" },
};

export default function UsersManager({ myRole, myId }: { myRole: string; myId: string }) {
  const [users, setUsers] = useState<AppUserRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [accounts, setAccounts] = useState<MetaAccount[]>([]);
  const [clients, setClients] = useState<string[]>([]);
  const [clientDetails, setClientDetails] = useState<ClientDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // New/edit-client form state
  const [brand, setBrand] = useState("");
  const [pic, setPic] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [editingOriginalName, setEditingOriginalName] = useState<string | null>(null);
  const [savingClient, setSavingClient] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [deletingClient, setDeletingClient] = useState<string | null>(null);
  const [deletingUser, setDeletingUser] = useState<string | null>(null);
  const [showInviteForm, setShowInviteForm] = useState(false);

  // New-invite form state
  const [newRole, setNewRole] = useState<"superadmin" | "advertiser" | "client">("client");
  const [newClient, setNewClient] = useState("");
  const [newClientCustom, setNewClientCustom] = useState("");
  const [newAccounts, setNewAccounts] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    const [u, i, a, c] = await Promise.all([
      fetch("/api/users").then((r) => r.json()),
      fetch("/api/invites").then((r) => r.json()),
      fetch("/api/meta/accounts").then((r) => r.json()),
      fetch("/api/clients").then((r) => r.json()),
    ]);
    if (u.ok) setUsers(u.users);
    if (i.ok) setInvites(i.invites);
    if (a.ok) setAccounts(a.accounts);
    if (c.ok) {
      setClients(((c.clients ?? []) as { name: string }[]).map((x) => x.name));
      setClientDetails(c.details ?? []);
    }
    setLoading(false);
  }

  async function createClient() {
    setSavingClient(true);
    setClientError(null);
    try {
      const isEdit = Boolean(editingOriginalName);
      const res = await fetch("/api/clients", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isEdit
            ? { originalName: editingOriginalName, name: brand.trim(), pic: pic.trim(), email: clientEmail.trim() }
            : { name: brand.trim(), pic: pic.trim(), email: clientEmail.trim() }
        ),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      flash(isEdit ? `Client "${brand.trim()}" updated.` : `Client "${brand.trim()}" saved.`);
      cancelEdit();
      loadAll();
    } catch (e) {
      setClientError((e as Error).message);
    } finally {
      setSavingClient(false);
    }
  }

  function startEdit(c: ClientDetail) {
    setEditingOriginalName(c.name);
    setBrand(c.name);
    setPic(c.pic ?? "");
    setClientEmail(c.contact_email ?? "");
    setClientError(null);
  }

  function cancelEdit() {
    setEditingOriginalName(null);
    setBrand("");
    setPic("");
    setClientEmail("");
  }

  async function deleteClient(name: string) {
    if (!window.confirm(`Delete client "${name}"? Campaigns assigned to it will fall back to Unassigned.`)) return;
    setDeletingClient(name);
    try {
      await fetch(`/api/clients?name=${encodeURIComponent(name)}`, { method: "DELETE" });
      flash(`Client "${name}" deleted.`);
      if (editingOriginalName === name) cancelEdit();
      loadAll();
    } finally {
      setDeletingClient(null);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  async function createInvite() {
    setCreating(true);
    setCreateError(null);
    const clientName = newClient === "__custom__" ? newClientCustom.trim() : newClient;
    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: newRole,
          clientName: newRole === "client" ? clientName : undefined,
          adAccountIds: newRole === "advertiser" ? newAccounts : undefined,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await navigator.clipboard.writeText(`${window.location.origin}/invite/${json.token}`);
      flash("Invite link copied to clipboard!");
      setNewClient("");
      setNewClientCustom("");
      setNewAccounts([]);
      setShowInviteForm(false);
      loadAll();
    } catch (e) {
      setCreateError((e as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function copyLink(token: string) {
    await navigator.clipboard.writeText(`${window.location.origin}/invite/${token}`);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 1500);
  }

  async function revoke(token: string) {
    await fetch(`/api/invites/${token}`, { method: "DELETE" });
    loadAll();
  }

  async function regenerate(token: string) {
    await fetch(`/api/invites/${token}/regenerate`, { method: "POST" });
    await copyLink(token);
    flash("Link renewed and copied!");
    loadAll();
  }

  async function sendReset(email: string) {
    const res = await fetch("/api/users/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const json = await res.json();
    flash(json.ok ? `Reset link sent to ${email}` : json.error);
  }

  async function deleteUser(id: string, username: string) {
    if (!window.confirm(`Remove "${username}"? They'll lose access immediately. This can't be undone.`)) return;
    setDeletingUser(id);
    try {
      const res = await fetch(`/api/users/${id}`, { method: "DELETE" });
      const json = await res.json();
      flash(json.ok ? `"${username}" removed.` : json.error);
      if (json.ok) loadAll();
    } finally {
      setDeletingUser(null);
    }
  }

  const clientOptions = useMemo(
    () => [...clients.map((c) => ({ value: c, label: c })), { value: "__custom__", label: "＋ New client…" }],
    [clients]
  );

  const myLevel: Role = isRole(myRole) ? myRole : "client";
  const inviteOptions = invitableRoles(myLevel);

  return (
    <div className="flex flex-col gap-5">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 rounded-lg bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-300" style={{ boxShadow: "0 8px 24px rgba(0,0,0,0.4), inset 0 0 0 1px rgba(52,211,153,0.4)" }}>
          {toast}
        </div>
      )}

      {/* The four access levels */}
      <div className="glass-panel p-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-200">Access levels</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[...ROLE_SUMMARY].reverse().map((r) => {
            const badge = ROLE_BADGE[r.role];
            const Icon = badge.icon;
            return (
              <div key={r.role} className={`rounded-xl border border-white/[0.06] p-3.5 ${r.role === myLevel ? "bg-white/[0.04]" : ""}`}>
                <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                  <Icon size={11} /> {r.title}
                </span>
                {r.role === myLevel && <span className="ml-2 text-[10px] font-semibold text-cyan-300">You</span>}
                <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{r.text}</p>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[10px] text-slate-500">You can invite, remove and reset users on levels below your own.</p>
      </div>

      {/* New client */}
      <div className="glass-panel p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-200">
          {editingOriginalName ? `Editing "${editingOriginalName}"` : "New client"}
          {editingOriginalName && (
            <button onClick={cancelEdit} className="flex items-center gap-1 rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-slate-400 hover:bg-white/[0.1]">
              <X size={10} /> Cancel
            </button>
          )}
        </h3>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1.5 flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
              <Building2 size={11} /> Brand
            </label>
            <input
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. Proone"
              className="w-[180px] rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[10px] uppercase tracking-wider text-slate-500">PIC</label>
            <input
              value={pic}
              onChange={(e) => setPic(e.target.value)}
              placeholder="Person in charge"
              className="w-[180px] rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
              <Mail size={11} /> Email <span className="normal-case text-slate-600">(optional)</span>
            </label>
            <input
              type="email"
              value={clientEmail}
              onChange={(e) => setClientEmail(e.target.value)}
              placeholder="contact@brand.com"
              className="w-[200px] rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none"
            />
          </div>
          <button
            onClick={createClient}
            disabled={savingClient || !brand.trim()}
            className="flex items-center gap-2 rounded-lg bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.4)" }}
          >
            {savingClient ? <Loader2 size={13} className="animate-spin" /> : <Building2 size={13} />}
            {editingOriginalName ? "Update Client" : "Save Client"}
          </button>
        </div>
        {clientError && <p className="mt-2 text-xs text-rose-400">{clientError}</p>}

        {clientDetails.length > 0 && (
          <div className="mt-4 flex flex-col gap-1.5 border-t border-white/[0.06] pt-4">
            {clientDetails.map((c) => (
              <div key={c.name} className="flex items-center gap-3 rounded-lg border border-white/[0.06] px-3 py-2 text-xs">
                <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">{c.name}</span>
                <span className="text-slate-400">{c.pic || "—"}</span>
                <span className="ml-auto text-slate-500">{c.contact_email || "—"}</span>
                <button onClick={() => startEdit(c)} className="flex items-center gap-1 rounded-md bg-white/[0.05] px-2 py-1 text-[11px] text-slate-300 hover:bg-white/[0.1]">
                  <Pencil size={11} /> Edit
                </button>
                <button
                  onClick={() => deleteClient(c.name)}
                  disabled={deletingClient === c.name}
                  className="flex items-center gap-1 rounded-md bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                >
                  {deletingClient === c.name ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={11} />}
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create invite */}
      {!showInviteForm ? (
        <button
          onClick={() => setShowInviteForm(true)}
          className="flex items-center gap-2 self-start rounded-lg bg-cyan-500/15 px-4 py-2.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25"
          style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.4)" }}
        >
          <UserPlus size={14} /> Invite New User
        </button>
      ) : (
      <div className="glass-panel p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-200">
          Invite a new user
          <button onClick={() => setShowInviteForm(false)} className="ml-auto flex items-center gap-1 rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-slate-400 hover:bg-white/[0.1]">
            <X size={10} /> Cancel
          </button>
        </h3>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1.5 block text-[10px] uppercase tracking-wider text-slate-500">Role</label>
            <CustomSelect
              className="min-w-[140px]"
              value={newRole}
              onChange={(v) => setNewRole(v as "superadmin" | "advertiser" | "client")}
              options={[
                ...(["client", "advertiser", "superadmin"] as Role[]).filter((r) => inviteOptions.includes(r)).map((r) => ({ value: r, label: ROLE_LABEL[r] })),
              ]}
            />
          </div>

          {newRole === "superadmin" ? (
            <p className="pb-2 text-xs text-slate-500">Full access — no scope needed.</p>
          ) : newRole === "client" ? (
            <div>
              <label className="mb-1.5 block text-[10px] uppercase tracking-wider text-slate-500">Client</label>
              <CustomSelect className="min-w-[160px]" value={newClient} onChange={setNewClient} placeholder="Choose client" options={clientOptions} />
              {newClient === "__custom__" && (
                <input
                  value={newClientCustom}
                  onChange={(e) => setNewClientCustom(e.target.value)}
                  placeholder="New client name"
                  className="mt-2 w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500/50 focus:outline-none"
                />
              )}
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-[10px] uppercase tracking-wider text-slate-500">Ad Accounts</label>
              <div className="flex flex-wrap gap-1.5 rounded-lg border border-white/[0.12] bg-[#0b0e14] p-2">
                {accounts.map((a) => {
                  const active = newAccounts.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setNewAccounts((prev) => (active ? prev.filter((x) => x !== a.id) : [...prev, a.id]))}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                        active ? "bg-cyan-500/20 text-cyan-300" : "bg-white/[0.04] text-slate-400 hover:bg-white/[0.08]"
                      }`}
                    >
                      {a.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            onClick={createInvite}
            disabled={
              creating ||
              (newRole === "client"
                ? !(newClient === "__custom__" ? newClientCustom.trim() : newClient)
                : newRole === "advertiser"
                ? newAccounts.length === 0
                : false)
            }
            className="flex items-center gap-2 rounded-lg bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.4)" }}
          >
            {creating ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
            Create Invite Link
          </button>
        </div>
        {createError && <p className="mt-2 text-xs text-rose-400">{createError}</p>}
      </div>
      )}

      {/* Pending invites */}
      {invites.length > 0 && (
        <div className="glass-panel p-5">
          <h3 className="mb-3 text-sm font-semibold text-slate-200">Invite links</h3>
          <div className="flex flex-col gap-2">
            {invites.map((inv) => {
              const expired = new Date(inv.expires_at) < new Date();
              const badge = ROLE_BADGE[inv.role];
              const Icon = badge.icon;
              return (
                <div key={inv.token} className="flex items-center gap-3 rounded-lg border border-white/[0.06] px-3 py-2.5">
                  <span className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                    <Icon size={11} />
                    {inv.role === "client" ? inv.client_name : ROLE_LABEL[inv.role]}
                  </span>
                  <span className="text-xs text-slate-500">
                    {inv.status === "pending" && !expired && "Pending"}
                    {inv.status === "pending" && expired && "Expired"}
                    {inv.status === "completed" && "Completed"}
                    {inv.status === "revoked" && "Revoked"}
                  </span>
                  <div className="ml-auto flex items-center gap-1.5">
                    {inv.status === "pending" && !expired && (
                      <>
                        <button onClick={() => copyLink(inv.token)} className="flex items-center gap-1 rounded-md bg-white/[0.05] px-2 py-1 text-[11px] text-slate-300 hover:bg-white/[0.1]">
                          {copiedToken === inv.token ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                          Copy
                        </button>
                        <button onClick={() => revoke(inv.token)} className="flex items-center gap-1 rounded-md bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20">
                          <Ban size={11} /> Revoke
                        </button>
                      </>
                    )}
                    {(inv.status !== "pending" || expired) && (
                      <button onClick={() => regenerate(inv.token)} className="flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-500/20">
                        <RotateCcw size={11} /> Recreate link
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Existing users */}
      <div className="glass-panel p-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-200">Users</h3>
        {loading ? (
          <p className="py-6 text-center text-xs text-slate-500">Loading…</p>
        ) : users.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No users yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="px-3 py-2.5 font-semibold">Role</th>
                  <th className="px-3 py-2.5 font-semibold">Username</th>
                  <th className="px-3 py-2.5 font-semibold">Email</th>
                  <th className="px-3 py-2.5 font-semibold">Scope</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const badge = ROLE_BADGE[u.role];
                  const Icon = badge.icon;
                  return (
                    <tr key={u.id} className="border-t border-white/[0.05] hover:bg-white/[0.02]">
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                          <Icon size={11} />
                          {ROLE_LABEL[u.role]}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-100">{u.username}</td>
                      <td className="px-3 py-2.5 text-slate-400">{u.email}</td>
                      <td className="px-3 py-2.5 text-slate-400">
                        {u.client_name && <span>{u.client_name}</span>}
                        {u.adAccountIds?.length > 0 && (
                          <span>{u.adAccountIds.map((id) => accounts.find((a) => a.id === id)?.name ?? id).join(", ")}</span>
                        )}
                        {!u.client_name && u.adAccountIds?.length === 0 && <span className="text-slate-600">—</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {(u.id === myId || canManageRole(myLevel, u.role)) && (
                          <button
                            onClick={() => sendReset(u.email)}
                            className="flex items-center gap-1 rounded-md bg-white/[0.05] px-2 py-1 text-[11px] text-slate-300 hover:bg-white/[0.1]"
                          >
                            <KeyRound size={11} /> Reset
                          </button>
                          )}
                          {u.id !== myId && canManageRole(myLevel, u.role) && (
                            <button
                              onClick={() => deleteUser(u.id, u.username)}
                              disabled={deletingUser === u.id}
                              className="flex items-center gap-1 rounded-md bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                            >
                              {deletingUser === u.id ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={11} />}
                              Remove
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
