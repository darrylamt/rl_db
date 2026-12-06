"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireFederation } from "@/lib/auth";
import { writeFitness, clearFitnessEntry } from "@/lib/fitnessWrite";

export async function logAdminFitness(fd: FormData) {
  const user = await requireFederation();
  const outcome = await writeFitness(user, null, fd);
  revalidatePath("/admin/fitness");
  redirect(`/admin/fitness?${new URLSearchParams(outcome as any)}`);
}

export async function clearAdminFitness(fitnessId: string, fd: FormData) {
  const user = await requireFederation();
  const outcome = await clearFitnessEntry(user, null, fitnessId, fd);
  revalidatePath("/admin/fitness");
  redirect(`/admin/fitness?${new URLSearchParams(outcome as any)}`);
}
