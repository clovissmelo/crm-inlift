import { listActiveContactOutcomeTypes } from "@/lib/classifications/contact-commercial";
import { listActiveTechnicalResultTypes } from "@/lib/classifications/technical-result";
import { listResultRegistrationAssociations } from "@/lib/classifications/result-associations";
import { all } from "@/lib/db";

export async function loadC3IntegrationCatalog() {
  const [technical, contact, commercial, associations] = await Promise.all([
    listActiveTechnicalResultTypes(),
    listActiveContactOutcomeTypes(),
    all<{
      id: number;
      slug: string;
      name: string;
      layer: string;
      suggest_follow_up: boolean;
      require_schedule_return: boolean;
      requires_meeting: boolean;
      sort_order: number;
    }>(
      `
        SELECT id, slug, name, layer, suggest_follow_up, require_schedule_return, requires_meeting,
          COALESCE(sort_order_override, sort_order, 0) AS sort_order
        FROM approach_result_types
        WHERE status = 'active' AND layer = 'commercial'
        ORDER BY sort_order, id
      `
    ),
    listResultRegistrationAssociations({ status: "active" })
  ]);

  return {
    call_technical_result_types: technical.map((t) => ({
      id: t.id,
      slug: t.slug,
      display_name: t.display_name,
      answered: t.answered
    })),
    contact_outcome_types: contact.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      requires_conversation: c.requires_conversation
    })),
    commercial_result_types: commercial.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      suggest_follow_up: r.suggest_follow_up,
      require_schedule_return: r.require_schedule_return,
      requires_meeting: r.requires_meeting
    })),
    result_registration_associations: associations.map((a) => ({
      id: a.id,
      call_technical_result_type_id: a.call_technical_result_type_id,
      commercial_result_type_id: a.commercial_result_type_id,
      status: a.status
    }))
  };
}