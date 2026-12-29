/**
 * Pediu retorno em ligação atendida precisa aceitar agendar retorno.
 * npx tsx scripts/test-return-registration-rules.ts
 */
import assert from "node:assert/strict";
import {
  defaultNextTypeForResult,
  resolveAllowedNextActions,
  resolveSubmittedNextType,
  shouldShowNextStepField,
  validateNextActionChoice
} from "../src/lib/approach-next-actions";
import { resolveEffectiveBdrRules } from "../src/lib/attendance/bdr-registration";
import { enforceRulesForAction } from "../src/lib/attendance/operational-actions";

function testCatalogReturnRequiredDespiteNoneOnly() {
  const row = {
    allowed_next_actions: ["none"],
    require_schedule_return: true
  };
  assert.deepEqual(resolveAllowedNextActions(row), ["schedule_return"]);
  assert.equal(defaultNextTypeForResult(row), "schedule_return");
  assert.equal(validateNextActionChoice(row, "schedule_return"), null);
  assert.equal(
    validateNextActionChoice(row, "none"),
    "Próximo passo não permitido para este resultado comercial."
  );
  assert.equal(shouldShowNextStepField(row), true);
}

function testAttendancePediuRetornoIgnoresCatalogNone() {
  const effective = resolveEffectiveBdrRules(
    {
      id: 6,
      slug: "pediu_retorno",
      name: "Pediu retorno",
      collect_notes: true,
      require_schedule_return: false,
      require_final_registration: true,
      ask_decision_maker: false,
      allowed_next_actions: ["none"]
    },
    [
      {
        answered: true,
        operational_action: "pediu_retorno",
        commercial_result_type_id: 6,
        name: "Pediu retorno"
      }
    ]
  );
  assert.equal(effective.require_schedule_return, true);
  assert.deepEqual(effective.allowed_next_actions, ["schedule_return"]);
  assert.equal(validateNextActionChoice(effective, "schedule_return"), null);
  assert.equal(
    validateNextActionChoice(effective, "none"),
    "Próximo passo não permitido para este resultado comercial."
  );
}

function testSemInteresseStillRejectsReturn() {
  const rules = enforceRulesForAction("sem_interesse");
  assert.deepEqual(rules.allowed_next_actions, ["close"]);
  assert.equal(
    validateNextActionChoice(
      { allowed_next_actions: rules.allowed_next_actions, require_schedule_return: rules.require_schedule_return },
      "schedule_return"
    ),
    "Próximo passo não permitido para este resultado comercial."
  );
  assert.equal(
    validateNextActionChoice(
      { allowed_next_actions: rules.allowed_next_actions, require_schedule_return: rules.require_schedule_return },
      "close"
    ),
    null
  );

  const effective = resolveEffectiveBdrRules(
    {
      id: 8,
      slug: "sem_interesse",
      name: "Sem interesse",
      collect_notes: true,
      require_schedule_return: false,
      require_final_registration: true,
      allowed_next_actions: ["none"]
    },
    [
      {
        answered: true,
        operational_action: "sem_interesse",
        commercial_result_type_id: 8,
        name: "Sem interesse"
      }
    ]
  );
  assert.deepEqual(effective.allowed_next_actions, ["close"]);
  assert.equal(
    validateNextActionChoice(effective, "schedule_return"),
    "Próximo passo não permitido para este resultado comercial."
  );
}

function testReuniaoStillRejectsReturn() {
  const rules = enforceRulesForAction("reuniao_agendada");
  assert.equal(
    validateNextActionChoice(
      {
        allowed_next_actions: rules.allowed_next_actions,
        requires_meeting: rules.requires_meeting
      },
      "schedule_return"
    ),
    "Próximo passo não permitido para este resultado comercial."
  );
}

function testSemContatoDoesNotKeepStaleSchedule() {
  const effective = resolveEffectiveBdrRules(
    {
      id: 10,
      slug: "sem_contato",
      name: "Sem contato",
      collect_notes: false,
      require_schedule_return: true,
      require_final_registration: false,
      allowed_next_actions: ["schedule_return"]
    },
    [
      {
        answered: true,
        operational_action: "sem_contato",
        commercial_result_type_id: 10,
        name: "Sem contato"
      }
    ]
  );
  assert.equal(effective.require_schedule_return, false);
  assert.equal(effective.require_final_registration, false);
  assert.deepEqual(effective.allowed_next_actions, ["none"]);
  assert.equal(resolveSubmittedNextType(effective, "schedule_return"), "none");
  assert.equal(validateNextActionChoice(effective, "none"), null);
}

function testPediuRetornoStillRequiresSchedule() {
  const effective = resolveEffectiveBdrRules(
    {
      id: 6,
      slug: "pediu_retorno",
      name: "Pediu retorno",
      collect_notes: true,
      require_schedule_return: true,
      require_final_registration: true,
      allowed_next_actions: ["none"]
    },
    [
      {
        answered: true,
        operational_action: "pediu_retorno",
        commercial_result_type_id: 6,
        name: "Pediu retorno"
      }
    ]
  );
  assert.equal(resolveSubmittedNextType(effective, "none"), "schedule_return");
  assert.equal(validateNextActionChoice(effective, "schedule_return"), null);
}

function main() {
  testCatalogReturnRequiredDespiteNoneOnly();
  testAttendancePediuRetornoIgnoresCatalogNone();
  testSemInteresseStillRejectsReturn();
  testReuniaoStillRejectsReturn();
  testSemContatoDoesNotKeepStaleSchedule();
  testPediuRetornoStillRequiresSchedule();
  console.log("test-return-registration-rules: OK");
}

main();
