/**
 * Sinais de atendimento e reuso do contato do roteiro.
 * npx tsx scripts/test-call-answer-signals.ts
 */
import assert from "node:assert/strict";
import {
  hangupCauseMeansUnanswered,
  listedCallWasAnswered,
  resolveHangupAnswer
} from "../src/lib/api4com/answer-signals";
import { callScriptMayAdvance } from "../src/lib/api4com/call-registration";
import { contactIdFromScriptLog, personFromScriptLog } from "../src/lib/call-script-log";

function testHangupUsesAnsweredAtEvenIfStillRinging() {
  const resolved = resolveHangupAnswer({
    storedAnsweredAt: null,
    payloadAnsweredAt: "2026-12-28T15:03:10.000Z",
    conversationDuration: 40,
    callStatus: "ringing",
    startedAt: "2026-12-28T15:02:20.000Z",
    nowIso: "2026-12-28T15:04:00.000Z",
    hangupCause: "NORMAL_CLEARING"
  });
  assert.equal(resolved.clearAnswered, false);
  assert.equal(resolved.answeredAt, "2026-12-28T15:03:10.000Z");
}

function testConversationDurationProvesAnswer() {
  const resolved = resolveHangupAnswer({
    storedAnsweredAt: null,
    payloadAnsweredAt: null,
    conversationDuration: 41,
    callStatus: "ringing",
    startedAt: "2026-12-28T15:02:20.000Z",
    nowIso: "2026-12-28T15:04:00.000Z",
    hangupCause: "NORMAL_CLEARING"
  });
  assert.equal(resolved.answeredAt, "2026-12-28T15:02:20.000Z");
}

function testWallClockAloneDoesNotProveAnswer() {
  const resolved = resolveHangupAnswer({
    storedAnsweredAt: null,
    payloadAnsweredAt: null,
    conversationDuration: null,
    callStatus: "ringing",
    startedAt: "2026-12-28T15:02:20.000Z",
    nowIso: "2026-12-28T15:04:00.000Z",
    hangupCause: "NORMAL_CLEARING"
  });
  assert.equal(resolved.answeredAt, null);
  assert.equal(resolved.clearAnswered, false);
}

function testZeroConversationClearsAnswer() {
  const resolved = resolveHangupAnswer({
    storedAnsweredAt: "2026-12-28T15:03:10.000Z",
    payloadAnsweredAt: null,
    conversationDuration: 0,
    callStatus: "in_progress",
    startedAt: "2026-12-28T15:02:20.000Z",
    nowIso: "2026-12-28T15:04:00.000Z",
    hangupCause: "NO_ANSWER"
  });
  assert.equal(resolved.answeredAt, null);
  assert.equal(resolved.clearAnswered, true);
}

function testListedCall() {
  assert.equal(
    listedCallWasAnswered({
      endedAt: "2026-12-28T15:04:00.000Z",
      duration: 41,
      hangupCause: "NORMAL_CLEARING"
    }),
    true
  );
  assert.equal(
    listedCallWasAnswered({
      endedAt: "2026-12-28T15:04:00.000Z",
      duration: 0,
      hangupCause: "NORMAL_CLEARING"
    }),
    false
  );
  assert.equal(hangupCauseMeansUnanswered("NO_ANSWER"), true);
}

function testScriptAdvanceGate() {
  assert.equal(callScriptMayAdvance({ id: 10, status: "ringing", answered_at: null }), false);
  assert.equal(callScriptMayAdvance({ id: 10, status: "in_progress", answered_at: null }), true);
  assert.equal(
    callScriptMayAdvance({ id: 10, status: "ringing", answered_at: "2026-12-28T15:03:10.000Z" }),
    true
  );
  assert.equal(callScriptMayAdvance({ id: -1, status: "ringing" }), true);
}

function testScriptContactReuse() {
  const log = [
    {
      at: "2026-12-28T15:04:00.000Z",
      step_id: "contato",
      step_title: "Contato Decisor",
      action: "capture" as const,
      contact_layer: "decisor" as const,
      selected_contact_id: -101,
      contact_register_mode: "existing" as const,
      capture_notes: [
        { label: "Nome do decisor *", value: "Clóvis Melo", field_key: "nome" },
        { label: "Função / cargo", value: "Sócio", field_key: "cargo" }
      ]
    }
  ];
  assert.equal(contactIdFromScriptLog(log), -101);
  assert.deepEqual(personFromScriptLog(log), { name: "Clóvis Melo", jobTitle: "Sócio" });
}

testHangupUsesAnsweredAtEvenIfStillRinging();
testConversationDurationProvesAnswer();
testWallClockAloneDoesNotProveAnswer();
testZeroConversationClearsAnswer();
testListedCall();
testScriptAdvanceGate();
testScriptContactReuse();
console.log("ok");
