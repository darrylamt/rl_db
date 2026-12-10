import Link from "next/link";
import { redirect } from "next/navigation";
import { confirmPasswordReset } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Choose a new password · RLFG" };

/**
 * Where the emailed link lands. Opening it does nothing on its own: the
 * button does (see confirmPasswordReset for why).
 */
export default function ConfirmResetPage({ searchParams }: { searchParams?: { token_hash?: string } }) {
  const token = searchParams?.token_hash ?? "";
  if (!token) redirect("/reset-password");

  return (
    <div className="min-h-screen bg-navy-950 text-white flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-navy-900 border border-white/10 rounded-lg p-8">
        <p className="text-gold-400 text-xs font-display tracking-widest uppercase">
          Rugby League Federation Ghana
        </p>
        <h1 className="font-display text-2xl font-bold mt-3 mb-2">Choose a new password</h1>
        <p className="text-navy-200 text-sm mb-6">
          Continue to sign in and pick a new password. The link in your email works once.
        </p>
        <form action={confirmPasswordReset}>
          <input type="hidden" name="token_hash" value={token} />
          <button className="w-full bg-gold-500 hover:bg-gold-400 text-navy-900 font-semibold px-4 py-2.5 rounded">
            Continue
          </button>
        </form>
        <p className="text-xs text-navy-300 mt-6 text-center">
          Didn&apos;t ask for this?{" "}
          <Link href="/admin/login" className="text-gold-400 hover:underline">
            Sign in as normal
          </Link>
          . Your password stays as it is.
        </p>
      </div>
    </div>
  );
}
