import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import {
  downloadDriveFile,
  driveConfigured,
  extractDriveFolderId,
  listDriveMediaInFolder,
} from "@/lib/services/drive";
import { PLATFORMS, validatePost, type ContentType, type MediaItem, type Platform, type TargetInput } from "@/lib/services/scheduler";

export const maxDuration = 120;

const MAX_BYTES = 50 * 1024 * 1024; // Supabase free-plan bucket limit

async function staff() {
  const me = await getCurrentUser();
  return me && me.role !== "client" ? me : null;
}

// GET /api/scheduler/drive-import?folder=<drive-url-or-id>
// Lists all videos and photos inside the given Google Drive folder.
export async function GET(req: NextRequest) {
  try {
    if (!(await staff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    if (!driveConfigured()) {
      return NextResponse.json({ ok: false, error: "Google Drive is not connected yet. Connect it in Storage first." }, { status: 400 });
    }

    const raw = req.nextUrl.searchParams.get("folder") ?? "";
    const folderId = extractDriveFolderId(raw);
    if (!folderId) {
      return NextResponse.json({ ok: false, error: "Paste a valid Google Drive folder URL or folder ID." }, { status: 400 });
    }

    const { folderName, files } = await listDriveMediaInFolder(folderId);
    return NextResponse.json({
      ok: true,
      folderId,
      folderName,
      maxBytes: MAX_BYTES,
      files: files.map((f) => ({
        ...f,
        tooLarge: f.size > MAX_BYTES,
      })),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "Could not read Google Drive folder." }, { status: 500 });
  }
}

interface ImportBody {
  fileId?: string;
  fileName?: string;
  mimeType?: string;
  kind?: "video" | "image";
  clientId?: string | null;
  caption?: string;
  scheduledAt?: string;
  status?: "draft" | "scheduled";
  targets?: TargetInput[];
}

// POST /api/scheduler/drive-import
// Copies 1 file from Google Drive -> Supabase Storage and creates 1 scheduled_post + targets.
export async function POST(req: NextRequest) {
  try {
    const me = await staff();
    if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    if (!db) return NextResponse.json({ ok: false, error: "Database not configured" }, { status: 500 });
    if (!driveConfigured()) return NextResponse.json({ ok: false, error: "Google Drive is not connected." }, { status: 400 });

    const b = (await req.json().catch(() => ({}))) as ImportBody;
    if (!b.fileId || !b.fileName) {
      return NextResponse.json({ ok: false, error: "Missing fileId or fileName." }, { status: 400 });
    }

    const targets = (Array.isArray(b.targets) ? b.targets : []).filter((t) => PLATFORMS.includes(t.platform as Platform));
    const kind: "video" | "image" = b.kind === "image" ? "image" : "video";
    const contentType: ContentType = kind === "video" ? "reel" : "image";
    const status = b.status === "scheduled" ? "scheduled" : "draft";
    const caption = (b.caption ?? "").trim();
    const when = b.scheduledAt ? new Date(b.scheduledAt) : new Date(Date.now() + 86_400_000);
    if (Number.isNaN(when.getTime())) {
      return NextResponse.json({ ok: false, error: "Invalid scheduledAt date." }, { status: 400 });
    }

    // Download from Google Drive
    const { data, mimeType } = await downloadDriveFile(b.fileId);
    if (data.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { ok: false, error: `"${b.fileName}" is ${(data.byteLength / 1048576).toFixed(1)} MB — max is 50 MB.` },
        { status: 400 }
      );
    }

    // Upload to Supabase Storage
    const ym = new Date().toISOString().slice(0, 7);
    const safe = b.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const storagePath = `${b.clientId || "general"}/${ym}/${crypto.randomUUID()}-${safe}`;
    const contentMime = b.mimeType || mimeType || (kind === "video" ? "video/mp4" : "image/jpeg");

    const { error: upErr } = await db.storage.from("social-media").upload(storagePath, data, {
      contentType: contentMime,
      upsert: false,
    });
    if (upErr) {
      return NextResponse.json({ ok: false, error: `Storage upload failed: ${upErr.message}` }, { status: 500 });
    }

    const publicUrl = db.storage.from("social-media").getPublicUrl(storagePath).data.publicUrl;
    const media: MediaItem[] = [
      {
        url: publicUrl,
        kind,
        name: b.fileName,
        size: data.byteLength,
      },
    ];

    if (status === "scheduled") {
      const problem = validatePost({ contentType, media, caption, targets });
      if (problem) {
        await db.storage.from("social-media").remove([storagePath]).catch(() => null);
        return NextResponse.json({ ok: false, error: problem }, { status: 400 });
      }
    }

    const nowIso = new Date().toISOString();
    const { data: post, error: postErr } = await db
      .from("scheduled_posts")
      .insert({
        client_id: b.clientId || null,
        caption,
        content_type: contentType,
        media,
        scheduled_at: when.toISOString(),
        status,
        created_by: me.username,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select("id")
      .single();

    if (postErr || !post) {
      await db.storage.from("social-media").remove([storagePath]).catch(() => null);
      return NextResponse.json({ ok: false, error: postErr?.message || "Could not create post." }, { status: 500 });
    }

    if (targets.length > 0) {
      const { error: tErr } = await db.from("scheduled_post_targets").insert(
        targets.map((t) => ({
          post_id: post.id,
          platform: t.platform,
          handle: t.handle ?? null,
          external_id: t.externalId ?? null,
        }))
      );
      if (tErr) {
        return NextResponse.json({ ok: false, error: tErr.message }, { status: 500 });
      }
    }

    return NextResponse.json({ ok: true, id: post.id, url: publicUrl });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "Import failed." }, { status: 500 });
  }
}
