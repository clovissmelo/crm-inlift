/** Textos de ajuda (PT) para a documentação pública C3 — manter alinhado ao schema em c3-schema.ts. */

export type ApiDocField = {
  name: string;
  required?: boolean;
  tip: string;
  group?: string;
};

export const C3_LIGACAO_FIELDS: ApiDocField[] = [
  {
    name: "external_call_id",
    required: true,
    tip: "Identificador único da ligação no C3. Repetir o mesmo valor retorna HTTP 409 (idempotência)."
  },
  {
    name: "client_id",
    required: true,
    tip: "ID do lead no CRM (vem da fila ou do cadastro do cliente)."
  },
  {
    name: "product_id",
    required: true,
    tip: "Produto/oportunidade em prospecção. Deve bater com o product_id usado na fila e no contexto de discagem."
  },
  {
    name: "call_technical_result_type_id",
    required: true,
    tip: "1ª camada — resultado técnico da ligação (atendida, não atendida, caixa postal…). ID de GET /catalogos → call_technical_result_types."
  },
  {
    name: "contact_outcome_type_id",
    required: true,
    tip: "2ª camada — o que aconteceu com o contato (falou com alguém, recusou, número errado…). ID de contact_outcome_types."
  },
  {
    name: "result_type_id",
    required: true,
    tip: "3ª camada — resultado comercial (interessado, sem interesse, agendar retorno…). ID de commercial_result_types; respeite associações com a camada técnica."
  },
  {
    name: "next_action",
    required: true,
    tip: 'Próximo passo operacional. Objeto com type: "none" | "schedule_return" | "schedule_meeting" | "pause" | "close" e campos extras conforme o tipo (ver abaixo).'
  },
  {
    name: "contact_id",
    tip: "Contato cadastrado no cliente que atendeu (opcional se informar client_phone_id ou phone_dialed)."
  },
  {
    name: "client_phone_id",
    tip: "ID do telefone elegível retornado em contexto-discagem (preferível para registrar tentativa no ciclo correto)."
  },
  {
    name: "phone_dialed",
    tip: "Número discado em texto, quando não houver client_phone_id (o CRM normaliza dígitos)."
  },
  {
    name: "occurred_at",
    tip: "Data/hora da ligação em ISO 8601 (ex.: 2026-12-01T14:30:00-03:00). Omisso = agora."
  },
  {
    name: "spoke_with_decision_maker",
    tip: "Obrigatório quando o resultado comercial exige (regra do CRM). true = falou com decisor; false = outra pessoa."
  },
  {
    name: "contacted_person_name",
    tip: "Nome da pessoa que atendeu a ligação (quando não é o decisor)."
  },
  {
    name: "contacted_person_job_title",
    tip: "Cargo/função da pessoa contatada."
  },
  {
    name: "contacted_person_notes",
    tip: "Observações livres sobre quem atendeu."
  },
  {
    name: "linked_contact_id",
    tip: "Vincular resposta a outro contato do cadastro, se aplicável."
  },
  {
    name: "registration_status",
    tip: 'Normalmente "final". Use "draft" só se o CRM permitir rascunho (integração costuma enviar final).'
  },
  {
    name: "duration_seconds",
    tip: "Duração da chamada em segundos (opcional; entra nas notas consolidadas)."
  },
  {
    name: "recording_url",
    tip: "URL pública ou interna da gravação (opcional; referência nas notas)."
  },
  {
    name: "transcript",
    tip: "Transcrição da conversa (opcional; truncada nas notas se muito longa)."
  },
  {
    name: "summary",
    tip: "Resumo gerado pela IA (opcional; prefixado nas notas como [IA])."
  },
  {
    name: "notes",
    tip: "Texto livre adicional da BDR/IA; mesclado com summary, transcrição e gravação no campo notes da abordagem."
  }
];

export const C3_NEXT_ACTION_FIELDS: ApiDocField[] = [
  {
    name: 'type: "none"',
    tip: "Nenhum agendamento; encerra o fluxo imediato da ligação."
  },
  {
    name: 'type: "schedule_return" | "schedule_meeting"',
    tip: "Exige scheduled_at (ISO). Opcional: contact_id, product_id, notes do agendamento."
  },
  {
    name: 'type: "pause" | "close"',
    tip: "Exige product_id e reason_id (motivos configurados no CRM). Pausa ou encerra prospecção daquele produto."
  }
];

export const C3_FILA_QUERY_FIELDS: ApiDocField[] = [
  { name: "product_id", required: true, tip: "Filtra leads na fila daquele produto (obrigatório)." },
  { name: "limit", tip: "Máximo de itens por página (padrão 50)." },
  { name: "offset", tip: "Paginação — quantos itens pular." },
  { name: "uf", tip: "Filtra por estado (sigla, ex.: SP)." },
  { name: "city", tip: "Filtra por cidade (nome exato, case insensitive)." },
  {
    name: "bdr_user_id",
    tip: "Filtra leads cujo clients.bdr_user_id é este usuário (ex.: BDR IA configurada no Admin)."
  },
  { name: "prioridade", tip: "Slug da prioridade operacional (tabela prospeccao_priority_types)." },
  { name: "search", tip: "Busca por nome fantasia, razão social ou CNPJ." }
];