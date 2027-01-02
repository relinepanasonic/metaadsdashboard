// Creates the campaign of a Campaign Brief in Meta: paused, one ad set, its ads.
// Every id is saved as soon as Meta returns it, and a second try first looks for what is already there,
// so a timeout or a refused ad never leads to two campaigns.

import { db } from "@/lib/supabase/db";
import { adsetParams, campaignParams, creativeParams, fullName, type GeoLocations } from "@/lib/meta/campaignBrief";
import type { AdMedia, Created, ProductBrief } from "@/lib/meta/productBrief";
import { graph, graphAll } from "./instagram";
import { listPages, loadAccountLinks, usableAdAccounts } from "./metaBusiness";

const TOKEN = process.env.META_ACCESS_TOKEN;
const BASE = `https://graph.facebook.com/${process.env.META_API_VERSION || "v21.0"}`;

/** Meta answered "no". Different from a lost connection, where nobody knows what happened. */
class MetaRefused extends Error {}

async function post<T>(path: string, params: Record<string, string>): Promise<T> {
  if (!TOKEN) throw new Error("Meta Ads not connected — set META_ACCESS_TOKEN.");
  const res = await fetch(`${BASE}/${path}`, { method: "POST", body: new URLSearchParams({ ...params, access_token: TOKEN }), cache: "no-store", signal: AbortSignal.timeout(60_000) });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number; error_user_title?: string; error_user_msg?: string } };
  if (!res.ok || json.error) {
    const e = json.error;
    const text = e ? [e.error_user_title, e.error_user_msg || e.message].filter(Boolean).join(": ") + (e.code ? ` (code ${e.code})` : "") : `Meta API ${res.status}`;
    throw e ? new MetaRefused(text) : new Error(text);
  }
  return json;
}

// ---------------------------------------------------------------- choices for the screen

export interface LibraryAd {
  name: string;
  thumbnail: string;
  media: AdMedia;
}

interface RawLibraryAd {
  name: string;
  creative?: {
    thumbnail_url?: string;
    video_id?: string;
    image_hash?: string;
    object_story_spec?: { page_id?: string; video_data?: { video_id?: string }; link_data?: { image_hash?: string } };
  };
}

/** The ad accounts this client may use here: its own and shared ones, never an unlinked account. */
export async function accountsOfClient(clientId: string, allowed: string[] | null): Promise<{ id: string; name: string }[]> {
  const [accounts, { links }] = await Promise.all([usableAdAccounts(), loadAccountLinks()]);
  return accounts
    .filter((a) => {
      const l = links.get(a.id);
      return (allowed === null || allowed.includes(a.id)) && (l?.mode === "shared" || (l?.mode === "client" && l.clientId === clientId));
    })
    .map((a) => ({ id: a.id, name: a.name }));
}

/** The videos and images of an account's existing ads, and the Page those ads use most. */
export async function accountLibrary(accountId: string): Promise<{ library: LibraryAd[]; pageId: string }> {
  const ads = await graphAll<RawLibraryAd>(`/act_${accountId}/ads`, { fields: "name,creative{thumbnail_url,video_id,image_hash,object_story_spec}", limit: "50" });
  const library: LibraryAd[] = [];
  const pages = new Map<string, number>();
  for (const a of ads) {
    const c = a.creative;
    const page = c?.object_story_spec?.page_id;
    if (page) pages.set(page, (pages.get(page) ?? 0) + 1);
    const video = c?.video_id || c?.object_story_spec?.video_data?.video_id;
    const image = c?.image_hash || c?.object_story_spec?.link_data?.image_hash;
    if (!video && !image) continue;
    library.push({ name: a.name, thumbnail: c?.thumbnail_url ?? "", media: { kind: video ? "video" : "image", id: (video || image)!, label: a.name, account_id: accountId } });
  }
  return { library, pageId: [...pages].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "" };
}

export const pagesForAds = listPages;

/** Sends a file from our own storage to the ad account. Meta keeps its own copy. */
export async function uploadMedia(accountId: string, url: string, name: string): Promise<AdMedia> {
  const ours = `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "")}/storage/v1/object/public/social-media/`;
  if (!ours.startsWith("https://") || !url.startsWith(ours)) throw new Error("Upload the file here first.");
  const label = name.slice(0, 100) || "Campaign Brief";
  const head = await fetch(url, { method: "HEAD", cache: "no-store" });
  const type = head.headers.get("content-type") ?? "";
  if (type.startsWith("video/")) {
    const v = await post<{ id: string }>(`act_${accountId}/advideos`, { file_url: url, name: label });
    return { kind: "video", id: v.id, label, account_id: accountId };
  }
  if (!/^image\/(jpeg|png)/.test(type)) throw new Error("Use an MP4 or MOV video, or a JPG or PNG image.");
  const bytes = Buffer.from(await (await fetch(url, { cache: "no-store" })).arrayBuffer());
  if (bytes.length > 20_000_000) throw new Error("This image is too big. Use one under 20 MB.");
  const r = await post<{ images?: Record<string, { hash: string }> }>(`act_${accountId}/adimages`, { bytes: bytes.toString("base64") });
  const hash = Object.values(r.images ?? {})[0]?.hash;
  if (!hash) throw new Error("Meta did not accept this image.");
  return { kind: "image", id: hash, label, account_id: accountId };
}

// ---------------------------------------------------------------- before creating

/** Names of places to Meta's own keys. A name Meta does not know exactly is refused, never guessed. */
async function resolveLocations(names: string[]): Promise<GeoLocations> {
  if (names.some((n) => /^indonesia$/i.test(n))) return { countries: ["ID"] };
  const geo: Required<Omit<GeoLocations, "countries">> = { regions: [], cities: [] };
  for (const q of names) {
    const { data } = await graph<{ data: { key: string; name: string; type: string; country_code: string }[] }>("/search", {
      type: "adgeolocation", q, location_types: JSON.stringify(["region", "city"]), country_code: "ID", limit: "50",
    });
    const hits = data.filter((d) => d.country_code === "ID" && d.name.toLowerCase() === q.toLowerCase());
    const hit = hits.find((d) => d.type === "city") ?? hits.find((d) => d.type === "region");
    if (!hit) {
      const near = [...new Set(data.filter((d) => d.country_code === "ID").map((d) => d.name))].slice(0, 5);
      throw new Error(`Meta does not know the area "${q}".${near.length ? ` Did you mean: ${near.join(", ")}?` : ""}`);
    }
    (hit.type === "city" ? geo.cities : geo.regions).push({ key: hit.key });
  }
  return { ...(geo.regions.length ? { regions: geo.regions } : {}), ...(geo.cities.length ? { cities: geo.cities } : {}) };
}

/** A video must be fully processed, and needs a cover image. */
async function videoCover(ad: string, videoId: string): Promise<string> {
  const v = await graph<{ status?: { video_status?: string }; picture?: string; thumbnails?: { data: { uri: string; is_preferred?: boolean }[] } }>(`/${videoId}`, { fields: "status,picture,thumbnails{uri,is_preferred}" });
  const state = v.status?.video_status;
  if (state === "error") throw new Error(`Meta could not process the video of "${ad}". Upload it again as MP4.`);
  if (state && state !== "ready") throw new Error(`Meta is still processing the video of "${ad}". Try again in a minute or two.`);
  const t = v.thumbnails?.data ?? [];
  const cover = t.find((x) => x.is_preferred)?.uri ?? t[0]?.uri ?? v.picture;
  if (!cover) throw new Error(`The video of "${ad}" has no cover image yet. Try again in a minute or two.`);
  return cover;
}

// ---------------------------------------------------------------- creating

async function save(id: string, created: Created, extra: Record<string, unknown> = {}): Promise<void> {
  const { error } = await db!.from("product_briefs").update({ created, ...extra }).eq("id", id);
  if (error) throw new Error(`Could not save the progress: ${error.message}`);
}

const byName = async (path: string, name: string) =>
  (await graphAll<{ id: string; name: string; effective_status?: string }>(path, { fields: "id,name,effective_status" })).find((x) => x.name === name && !/^(DELETED|ARCHIVED)$/.test(x.effective_status ?? ""))?.id;

export async function createCampaign(b: ProductBrief, by: string): Promise<Created> {
  const acc = b.setup.account_id!;
  const ads = b.plan!.ads;
  const made: Created = { ...b.created, ads: { ...(b.created.ads ?? {}) }, notes: [] };

  // Everything that can go wrong without Meta's "create" is checked first.
  const todo = ads.filter((a) => !made.ads![a.name]?.ad_id);
  const [geo, covers] = await Promise.all([
    made.adset_id ? null : resolveLocations(b.setup.locations ?? ["Indonesia"]),
    Promise.all(todo.map((a) => (a.media!.kind === "video" ? videoCover(a.name, a.media!.id) : ""))),
  ]);

  if (!made.campaign_id) {
    const there = await byName(`/act_${acc}/campaigns`, fullName(b));
    if (there && !made.tried) throw new Error(`The ad account already has a campaign named "${fullName(b)}". Use another name in the brief.`);
    if (!there) {
      made.tried = true;
      await save(b.id, made);
    }
    made.campaign_id = there ?? (await post<{ id: string }>(`act_${acc}/campaigns`, campaignParams(b))).id;
    await save(b.id, made, { campaign_ids: [...new Set([...b.campaign_ids, made.campaign_id])] });
  }

  if (!made.adset_id) {
    made.adset_id = (await byName(`/${made.campaign_id}/adsets`, b.name)) ?? (await post<{ id: string }>(`act_${acc}/adsets`, adsetParams(b, made.campaign_id, geo!))).id;
    await save(b.id, made);
  }

  const inMeta = new Map((await graphAll<{ id: string; name: string }>(`/${made.adset_id}/ads`, { fields: "id,name" })).map((x) => [x.name, x.id]));
  const failed: string[] = [];
  for (const [i, ad] of todo.entries()) {
    const own = (made.ads![ad.name] ??= {});
    try {
      if (inMeta.has(ad.name)) own.ad_id = inMeta.get(ad.name);
      else {
        // The creative is made new each time, so an edited text or video is never ignored.
        const params = (withMessage: boolean) =>
          creativeParams({ ad, label: fullName(b), pageId: b.setup.page_id!, instagramId: b.setup.instagram_id, thumbnail: covers[i], whatsapp: b.plan!.whatsapp, withMessage });
        const make = (withMessage: boolean) => post<{ id: string }>(`act_${acc}/adcreatives`, params(withMessage));
        own.creative_id = (
          await make(true).catch(async (e) => {
            if (!(e instanceof MetaRefused) || !b.plan!.whatsapp?.ready_message) throw e;
            const plain = await make(false); // refused again = the ad itself is the problem, and that error is shown
            made.notes!.push(`"${ad.name}": Meta did not accept the ready-made WhatsApp message. Add it in Ads Manager.`);
            return plain;
          })
        ).id;
        own.ad_id = (await post<{ id: string }>(`act_${acc}/ads`, { name: ad.name, adset_id: made.adset_id, creative: JSON.stringify({ creative_id: own.creative_id }), status: "ACTIVE" })).id;
      }
    } catch (e) {
      failed.push(`"${ad.name}": ${(e as Error).message}`);
    }
    await save(b.id, made);
  }
  if (failed.length > 0) throw new Error(`The campaign is in Meta, paused, but ${failed.length} of ${ads.length} ads failed. ${failed.join(" ")} Fix this and try again: only the missing ads are added.`);

  // Trust Meta's own answer, not our request.
  const now = await graph<{ status: string }>(`/${made.campaign_id}`, { fields: "status" });
  if (now.status !== "PAUSED") made.notes!.push(`Meta shows this campaign as ${now.status}. Check it in Ads Manager.`);
  made.done_at = new Date().toISOString();
  await save(b.id, made, { approved_at: made.done_at, approved_by: by });
  return made;
}
