"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { addMember, type TeamResult } from "@/app/actions/team";

export function AddMemberForm({ canAddAdmin }: { canAddAdmin: boolean }) {
  const [state, action, pending] = useActionState<TeamResult, FormData>(addMember, null);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
      <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" required placeholder="teammate@example.com" /></Field>
      <Field label="Role" htmlFor="role"><Select id="role" name="role" defaultValue="staff">{canAddAdmin ? <option value="admin">Admin</option> : null}<option value="staff">Staff</option><option value="scanner">Door scanner</option></Select></Field>
      <Button loading={pending}>Add</Button>
      {state ? <Notice tone={state.ok ? "success" : "danger"} className="sm:col-span-3">{state.message}</Notice> : null}
    </form>
  );
}
