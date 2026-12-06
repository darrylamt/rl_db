"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireClub } from "@/lib/auth";
import { writeFitness, clearFitnessEntry } from "@/lib/fitnessWrite";

/** A club logging its own players' injuries, for when it has no medic. */
export async function logClubFitness(fd: FormData) {
  const { user, teamId } = await requireClub();
  const outcome = await writeFitness(user, teamId, fd);
  revalidatePath("/club/fitness");
  redirect(`/club/fitness?${new URLSearchParams(outcome as any)}`);
}

export async function clearClubFitness(fitnessId: string, fd: FormData) {
  const { user, teamId } = await requireClub();
  const outcome = await clearFitnessEntry(user, teamId, fitnessId, fd);
  revalidatePath("/club/fitness");
  redirect(`/club/fitness?${new URLSearchParams(outcome as any)}`);
}
