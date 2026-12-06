"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireMedic } from "@/lib/auth";
import { writeFitness, clearFitnessEntry } from "@/lib/fitnessWrite";

export async function logMedicFitness(fd: FormData) {
  const { user, teamId } = await requireMedic();
  const outcome = await writeFitness(user, teamId, fd);
  revalidatePath("/medic");
  redirect(`/medic?${new URLSearchParams(outcome as any)}`);
}

export async function clearMedicFitness(fitnessId: string, fd: FormData) {
  const { user, teamId } = await requireMedic();
  const outcome = await clearFitnessEntry(user, teamId, fitnessId, fd);
  revalidatePath("/medic");
  redirect(`/medic?${new URLSearchParams(outcome as any)}`);
}
