import { redirect } from "next/navigation";
import { HttpError, requireFounder } from "@/lib/server";
import type { Module } from "@/lib/types";
import Dashboard from "@/components/dashboard";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ module?: string }>;
}) {
  let email: string | undefined;
  try {
    email = (await requireFounder()).email;
  } catch (e) {
    if (e instanceof HttpError) redirect("/login");
    throw e;
  }
  const selected = (await searchParams).module;
  const module: Module = [
    "reports",
    "rooms",
    "users",
    "communications",
  ].includes(selected ?? "")
    ? (selected as Module)
    : "overview";
  return <Dashboard email={email ?? ""} module={module} />;
}
