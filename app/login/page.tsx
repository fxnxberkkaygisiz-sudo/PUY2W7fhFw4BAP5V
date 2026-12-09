"use client";

import { Suspense, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { signIn } from "./actions";

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Mailbox";

function LoginForm() {
  const params = useSearchParams();
  const next = params.get("next") || "/";
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      // Başarıda server action redirect() çağırır; burada dönmez (yönlendirme olur).
      const res = await signIn(undefined, fd);
      if (res?.error) setError(res.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-5 space-y-3">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="text-[12px] font-medium text-[#4b4f58]">E-posta</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-[13.5px] outline-none focus:border-brand"
          placeholder="ad@sirket.com"
        />
      </label>
      <label className="block">
        <span className="text-[12px] font-medium text-[#4b4f58]">Şifre</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-[13.5px] outline-none focus:border-brand"
          placeholder="••••••••"
        />
      </label>

      {error && (
        <p className="rounded-lg border border-[#e7b4b0] bg-[#fdf3f2] px-3 py-2 text-[12.5px] font-medium text-down">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="h-10 w-full rounded-lg bg-brand text-[14px] font-semibold text-white hover:brightness-110 disabled:opacity-60"
      >
        {pending ? "Giriş yapılıyor…" : "Giriş yap"}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#d9d9dc] px-4">
      <div className="w-full max-w-sm rounded-xl border border-line bg-white p-7 shadow-sm">
        <div className="mb-6 flex items-center gap-2">
          <svg viewBox="0 0 256 256" className="h-9 w-9 fill-brand" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M 1.09 111.36 A 128 128 0 1 1 1.09 144.64 L 216.04 144.64 A 89.6 89.6 0 0 0 45.33 93.44 L 95.62 93.44 A 47.36 47.36 0 0 1 172.34 111.36 Z M 46.45 165.12 A 89.6 89.6 0 0 0 209.55 165.12 L 157.41 165.12 A 47.36 47.36 0 0 1 98.59 165.12 Z"
            />
          </svg>
          <span className="text-[20px] font-semibold tracking-tight text-brand">{APP_NAME}</span>
        </div>
        <h1 className="text-[15px] font-semibold">Giriş yap</h1>
        <p className="mt-1 text-[12.5px] text-mute">
          Posta kutusuna erişmek için hesabınızla giriş yapın.
        </p>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
