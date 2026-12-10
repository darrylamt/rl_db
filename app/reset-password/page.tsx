import Link from "next/link";
import { requestPasswordReset } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reset your password · RLFG" };

/** Asking for a reset link. Public: the person cannot sign in, which is the point. */
export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams?: { sent?: string; expired?: string; off?: string; error?: string };
}) {
  const sent = !!searchParams?.sent;

  return (
    <div className="min-h-screen bg-navy-950 text-white flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-navy-900 border border-white/10 rounded-lg p-8">
        <Link href="/admin/login" className="text-gold-400 text-sm font-display tracking-widest hover:underline">
          ← Sign in
        </Link>
        <h1 className="font-display text-2xl font-bold mt-4 mb-2">
          {sent ? "Check your email" : "Reset your password"}
        </h1>

        {sent ? (
          <>
            <p className="text-navy-200 text-sm">
              If that address is linked to an account, we have sent it a link to choose a new
              password. It works once and only for an hour.
            </p>
            <p className="text-navy-300 text-sm mt-4">
              Nothing after a few minutes? Check your spam folder. Player sign-ins ending in
              @rlfg.com have no inbox, so the link goes to the email the federation has for you,
              or to your club. If none arrives, ask the federation to reset it.
            </p>
            <Link href="/reset-password" className="inline-block mt-6 text-sm text-gold-400 hover:underline">
              Try a different address
            </Link>
          </>
        ) : (
          <>
            <p className="text-navy-200 text-sm mb-6">
              Type the email you sign in with, your own email, or your club&apos;s contact email.
              We&apos;ll send a link to choose a new password.
            </p>

            {searchParams?.expired && (
              <div className="bg-red-900/40 border border-red-700 text-red-200 text-sm px-3 py-2 rounded mb-4">
                That link has expired or has already been used. Ask for a new one below.
              </div>
            )}
            {searchParams?.off && (
              <div className="bg-navy-950/80 border border-white/15 text-navy-100 text-sm px-3 py-2 rounded mb-4">
                Password reset by email is not switched on yet. Ask the federation to set you a
                new password.
              </div>
            )}
            {searchParams?.error && (
              <div className="bg-red-900/40 border border-red-700 text-red-200 text-sm px-3 py-2 rounded mb-4">
                That doesn&apos;t look like an email address.
              </div>
            )}

            <form action={requestPasswordReset} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1 text-navy-100">Email</label>
                <input
                  type="email"
                  name="email"
                  required
                  autoComplete="username"
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 rounded bg-navy-950/80 border border-navy-600 text-white focus:border-gold-400 focus:outline-none"
                />
              </div>
              <button className="w-full bg-gold-500 hover:bg-gold-400 text-navy-900 font-semibold px-4 py-2.5 rounded">
                Send me a link
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
