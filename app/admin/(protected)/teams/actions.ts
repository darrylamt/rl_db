"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { resolveImageUrl } from "@/lib/upload";
import { revalidatePath } from "next/cache";
import { writeWithOptionalColumns } from "@/lib/optionalColumns";

function str(fd: FormData, k: string) {
  const v = fd.get(k);
  if (typeof v !== "string") return null;
  return v.trim() || null;
}
function intOrNull(fd: FormData, k: string) {
  const v = str(fd, k);
  if (!v) return null;
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? null : n;
}

const TEAM_TYPES = ["club", "national", "president_xv"] as const;
type TeamType = (typeof TEAM_TYPES)[number];

function teamType(fd: FormData): TeamType {
  const v = str(fd, "team_type");
  return (TEAM_TYPES as readonly string[]).includes(v ?? "")
    ? (v as TeamType)
    : "club";
}

function payloadFromForm(fd: FormData) {
  return {
    name: str(fd, "name"),
    team_type: teamType(fd),
    division: str(fd, "division") ?? "men",
    region: str(fd, "region"),
    city: str(fd, "city"),
    founded_year: intOrNull(fd, "founded_year"),
    home_venue_id: str(fd, "home_venue_id"),
    manager_name: str(fd, "manager_name"),
    coach_name: str(fd, "coach_name"),
    // Slug is the club's public URL on the website (/clubs/panthers), so it is
    // a deliberate short name rather than something derived from the name.
    slug: slugify(str(fd, "slug")),
    legal_name: str(fd, "legal_name"),
    instagram_url: str(fd, "instagram_url"),
    is_public: fd.get("is_public") === "on",
    brand_color: str(fd, "brand_color"),
    logo_url: null as string | null,
  };
}

// Added by integration_schema.sql and team_brand_color.sql; a deploy can land
// before the migration.
const OPTIONAL_TEAM_COLUMNS = [
  "legal_name",
  "is_public",
  "division",
  "brand_color",
] as const;

/** Keep slugs URL-safe without silently changing what was typed. */
function slugify(v: string | null) {
  if (!v) return null;
  return v.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || null;
}

export async function createTeam(fd: FormData) {
  const supabase = createAdminClient();
  const payload = payloadFromForm(fd);
  if (!payload.name) throw new Error("Name is required");
  payload.logo_url = await resolveImageUrl(fd, "logo", "team-logos", "teams", null);
  const { error } = await writeWithOptionalColumns(
    payload,
    OPTIONAL_TEAM_COLUMNS,
    (values) => supabase.from("teams").insert(values)
  );
  if (error) throw new Error(error.message);
  revalidatePath("/admin/teams");
  revalidatePath("/admin/dashboard");
}

export async function updateTeam(id: string, fd: FormData) {
  const supabase = createAdminClient();
  // "*" rather than named columns: naming manager_photo_url before its
  // migration has run would fail the read, and the logo would be lost with it.
  const { data: existing } = await supabase
    .from("teams")
    .select("*")
    .eq("team_id", id)
    .maybeSingle();
  const payload = payloadFromForm(fd);
  if (!payload.name) throw new Error("Name is required");
  payload.logo_url = await resolveImageUrl(fd, "logo", "team-logos", "teams", existing?.logo_url);
  const { error } = await writeWithOptionalColumns(
    payload,
    OPTIONAL_TEAM_COLUMNS,
    (values) => supabase.from("teams").update(values).eq("team_id", id)
  );
  if (error) throw new Error(error.message);
  await saveManagerPhoto(supabase, id, fd, existing);
  await saveEmail(supabase, id, fd);
  revalidatePath("/admin/teams");
  revalidatePath(`/admin/teams/${id}`);
}

/**
 * The manager's photo, written on its own.
 *
 * Kept out of the main save because a missing column there drops every
 * optional column together, and one migration not yet run should not cost a
 * club its division or colour. Before team_manager_photo.sql the upload is
 * simply not kept; the error names the file to run.
 */
async function saveManagerPhoto(
  supabase: ReturnType<typeof createAdminClient>,
  teamId: string,
  fd: FormData,
  existing: any
) {
  const file = fd.get("manager_photo") as File | null;
  if (!file || file.size === 0) return;
  const url = await resolveImageUrl(
    fd,
    "manager_photo",
    "player-photos",
    "managers",
    existing?.manager_photo_url
  );
  const { error } = await supabase
    .from("teams")
    .update({ manager_photo_url: url })
    .eq("team_id", teamId);
  if (error?.code === "42703" || error?.code === "PGRST204") {
    throw new Error(
      "Saved, except the manager photo: run supabase/archive/team_manager_photo.sql, then upload it again."
    );
  }
  if (error) throw new Error(error.message);
}

/**
 * The club's public contact email, written on its own for the same reason
 * as the manager photo: before team_email.sql has run, everything else on
 * the form still saves.
 */
async function saveEmail(
  supabase: ReturnType<typeof createAdminClient>,
  teamId: string,
  fd: FormData
) {
  if (!fd.has("email")) return;
  const email = str(fd, "email");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`"${email}" doesn't look like an email address.`);
  }
  const { error } = await supabase
    .from("teams")
    .update({ email: email?.toLowerCase() ?? null })
    .eq("team_id", teamId);
  if (error?.code === "42703" || error?.code === "PGRST204") {
    throw new Error("Saved, except the email: run supabase/archive/team_email.sql, then save again.");
  }
  if (error) throw new Error(error.message);
}

export async function deleteTeam(id: string) {
  const supabase = createAdminClient();
  const { error } = await supabase.from("teams").delete().eq("team_id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/teams");
}

/**
 * Adds a school affiliated to a club. Shown on the club's page on the
 * website, with its crest when one is uploaded.
 */
export async function addClubSchool(teamId: string, fd: FormData) {
  const name = str(fd, "school_name");
  if (name) {
    const logo_url = await resolveImageUrl(fd, "school_logo", "team-logos", "schools", null);
    await createAdminClient()
      .from("club_schools")
      .insert({ team_id: teamId, name, location: str(fd, "school_location"), logo_url });
  }
  revalidatePath(`/admin/teams/${teamId}`);
}

/** Takes a school off a club's list. */
export async function removeClubSchool(teamId: string, schoolId: string) {
  await createAdminClient().from("club_schools").delete().eq("school_id", schoolId).eq("team_id", teamId);
  revalidatePath(`/admin/teams/${teamId}`);
}
