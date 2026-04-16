import { useEffect, useState } from "react";

type PasswordGateProps = {
  children: React.ReactNode;
};

const STORAGE_KEY = "third-place-access-granted";

export default function PasswordGate({ children }: PasswordGateProps) {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const correctPassword = import.meta.env.VITE_SITE_PASSWORD;

  useEffect(() => {
    const granted = localStorage.getItem(STORAGE_KEY);
    if (granted === "true") {
      setIsUnlocked(true);
    }
  }, []);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    if (!correctPassword) {
      setError("Site password is not configured.");
      return;
    }

    if (password === correctPassword) {
      localStorage.setItem(STORAGE_KEY, "true");
      setIsUnlocked(true);
      setError("");
      return;
    }

    setError("Incorrect password.");
  };

  if (isUnlocked) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-[#f5f2ea] flex items-center justify-center px-6">
      <div className="w-full max-w-md rounded-3xl border border-[#e4dfd4] bg-white p-8 shadow-sm">
        <div className="mb-6 text-center">
          <h1 className="text-3xl font-bold text-[#0f3b2f]">Third Places</h1>
          <p className="mt-2 text-sm text-[#5f6f6a]">
            Enter the access password to continue.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            className="w-full rounded-2xl border border-[#d9d4c7] px-4 py-3 outline-none focus:border-[#1f5b45]"
          />

          {error && (
            <p className="text-sm text-[#b4692f]">{error}</p>
          )}

          <button
            type="submit"
            className="w-full rounded-2xl bg-[#1f5b45] px-4 py-3 font-semibold text-white transition hover:bg-[#194c3a]"
          >
            Enter site
          </button>
        </form>
      </div>
    </div>
  );
}