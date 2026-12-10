// The four access levels of the app. Safe to import from client and server code.
//
//   Client      sees only their own brand's data (read-only)
//   Admin       works the ad accounts assigned to them; manages Client users
//   SuperAdmin  everything; manages Admins and Clients
//   Founder     god level; also manages SuperAdmins and cannot be touched by anyone else
//
// The stored value for "Admin" is still "advertiser" (the database and ~140 checks use it);
// only the label changed. Always show ROLE_LABEL, never the raw value.
export type Role = "founder" | "superadmin" | "advertiser" | "client";

export const ROLE_LABEL: Record<Role, string> = {
  founder: "Founder",
  superadmin: "SuperAdmin",
  advertiser: "Admin",
  client: "Client",
};

export const ROLE_RANK: Record<Role, number> = { client: 1, advertiser: 2, superadmin: 3, founder: 4 };

export const ROLE_SUMMARY: { role: Role; title: string; text: string }[] = [
  { role: "founder", title: "Founder (god level)", text: "Full access to everything, and the only level that can invite, remove or reset SuperAdmins. A Founder account cannot be removed or reset by anyone else." },
  { role: "superadmin", title: "SuperAdmin", text: "Full access to all clients, ad accounts, connections and storage. Can invite and manage Admins and Clients." },
  { role: "advertiser", title: "Admin", text: "Works on the ad accounts assigned to them. Can invite and manage Client users. Cannot create other staff." },
  { role: "client", title: "Client", text: "Read-only view of their own brand's data: overview, social media, ads and SEO. Nothing else." },
];

export const isRole = (v: unknown): v is Role => v === "founder" || v === "superadmin" || v === "advertiser" || v === "client";

// Strictly higher level than the target. Nobody outranks a Founder.
export const outranks = (actor: Role, target: Role): boolean => ROLE_RANK[actor] > ROLE_RANK[target];

// May this actor invite, remove or reset a user of this role? Only levels below their own.
export const canManageRole = (actor: Role, target: Role): boolean => actor !== "client" && outranks(actor, target);

// The roles an actor may create invites for.
export const invitableRoles = (actor: Role): Role[] => (["advertiser", "superadmin", "client"] as Role[]).filter((r) => canManageRole(actor, r));
