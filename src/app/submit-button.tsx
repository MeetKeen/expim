"use client";

import { useFormStatus } from "react-dom";

// Disabled while the action runs, so a double click cannot add an operation twice.
export function SubmitButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <button disabled={pending}>{children}</button>;
}
