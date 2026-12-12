"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Re-renders the server page while payment confirmation is pending (server re-verifies each time). */
export function StatusPoller({ seconds = 90 }: { seconds?: number }) {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (tries * 2 >= seconds) return;
    const t = setTimeout(() => {
      router.refresh();
      setTries((n) => n + 1);
    }, 2000);
    return () => clearTimeout(t);
  }, [tries, seconds, router]);
  return tries * 2 >= seconds ? <p className="text-sm text-muted">This is taking longer than usual. We&apos;ll email your tickets as soon as the payment clears.</p> : null;
}
