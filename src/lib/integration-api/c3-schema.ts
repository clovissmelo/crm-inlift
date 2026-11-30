import { approachCreateSchema } from "@/lib/validators";
import { z } from "zod";

/** Payload de registro de ligação C3 — espelha o cadastro de abordagem em 3 camadas. */
export const c3LigacaoSchema = approachCreateSchema
  .extend({
    external_call_id: z.string().trim().min(1, "external_call_id é obrigatório."),
    channel: z.literal("call").default("call"),
    call_technical_result_type_id: z.number().int().positive(),
    duration_seconds: z.number().int().nonnegative().optional().nullable(),
    recording_url: z.string().trim().optional().nullable(),
    transcript: z.string().trim().optional().nullable(),
    summary: z.string().trim().optional().nullable(),
    phone_dialed: z.string().trim().optional().nullable(),
    client_phone_id: z.number().int().positive().optional().nullable()
  })
  .omit({ api4com_call_row_id: true, call_origin: true });

export type C3LigacaoInput = z.infer<typeof c3LigacaoSchema>;