import Link from "next/link";
import type { Route } from "next";
import { ApiPortalCommandSimulator } from "@/components/api-portal-command-simulator";
import { requireApiPortalUser } from "@/lib/api-portal-auth";
import type { SimulatorPresetId } from "@/lib/integration-api/api-portal-simulator";

export const dynamic = "force-dynamic";

const PRESETS = new Set<SimulatorPresetId>(["status", "catalogos", "fila", "ligacoes", "contexto", "custom"]);

type Props = { searchParams: Promise<{ preset?: string }> };

export default async function ApiPortalSimuladorPage({ searchParams }: Props) {
  await requireApiPortalUser();
  const { preset: raw } = await searchParams;
  const initialPreset = raw && PRESETS.has(raw as SimulatorPresetId) ? (raw as SimulatorPresetId) : undefined;

  return (
    <div className="api-portal__shell">
      <Link href={"/api-portal" as Route} className="api-portal-back">
        ← Voltar ao portal
      </Link>
      <ApiPortalCommandSimulator initialPreset={initialPreset} />
    </div>
  );
}