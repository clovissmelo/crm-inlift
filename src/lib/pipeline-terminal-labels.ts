import type { PipelineStageKind } from "@/lib/pipeline-stages";

/** Rótulo exibido nas zonas terminais do funil (independente do nome no cadastro de etapas). */
export function pipelineTerminalDisplayName(kind: PipelineStageKind, stageName: string): string {
  if (kind === "won") return "Em fechamento";
  if (kind === "lost") return stageName;
  return stageName;
}