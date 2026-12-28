/**
 * Webhook de atendimento contra o banco local.
 * DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/crm_inlift npx tsx scripts/test-call-answer-webhook.ts
 */
import assert from "node:assert/strict";
import { processApi4comWebhook } from "../src/lib/api4com/calls";
import { get, run } from "../src/lib/db";

async function insertRingingCall(suffix: string) {
  const user = await get<{ id: number }>("SELECT id FROM users ORDER BY id LIMIT 1");
  const product = await get<{ id: number }>("SELECT id FROM products ORDER BY id LIMIT 1");
  assert.ok(user && product, "precisa de usuário e produto");
  const client = await run(
    `INSERT INTO clients (trade_name, legal_name, city, uf) VALUES (@name, @name, 'Acrelândia', 'AC')`,
    { name: `POSTO TESTE ${suffix}` }
  );
  const call = await run(
    `
      INSERT INTO api4com_calls (
        user_id, client_id, product_id, phone_dialed, extension, status, started_at, metadata_json, created_at, updated_at
      ) VALUES (
        @userId, @clientId, @productId, '11999990000', '1001', 'ringing', @now, @meta, @now, @now
      )
    `,
    {
      userId: user.id,
      clientId: Number(client.lastInsertRowid),
      productId: product.id,
      now: new Date().toISOString(),
      meta: JSON.stringify({ gateway: "inlift-crm", call_record_id: "pending" })
    }
  );
  const id = Number(call.lastInsertRowid);
  await run(`UPDATE api4com_calls SET metadata_json = @meta WHERE id = @id`, {
    id,
    meta: JSON.stringify({ gateway: "inlift-crm", call_record_id: String(id), user_id: String(user.id) })
  });
  return id;
}

async function readCall(id: number) {
  return get<{
    status: string;
    answered_at: string | null;
    technical_slug: string | null;
    approach_id: number | null;
  }>(
    `
      SELECT c.status, c.answered_at, tr.slug AS technical_slug, c.approach_id
      FROM api4com_calls c
      LEFT JOIN call_technical_result_types tr ON tr.id = c.technical_result_type_id
      WHERE c.id = @id
    `,
    { id }
  );
}

async function main() {
  const answerId = await insertRingingCall("answer");
  await processApi4comWebhook(
    {
      eventType: "channel-answer",
      id: `call-answer-${answerId}`,
      startedAt: new Date().toISOString(),
      metadata: { gateway: "inlift-crm", call_record_id: String(answerId) }
    },
    `test-answer-${answerId}`
  );
  const answered = await readCall(answerId);
  assert.equal(answered?.status, "in_progress");
  assert.ok(answered?.answered_at, "channel-answer precisa gravar answered_at");

  const missedId = await insertRingingCall("missed-answer");
  const started = new Date(Date.now() - 58_000).toISOString();
  const answeredAt = new Date(Date.now() - 40_000).toISOString();
  await processApi4comWebhook(
    {
      eventType: "channel-hangup",
      id: `call-hangup-${missedId}`,
      startedAt: started,
      answeredAt,
      endedAt: new Date().toISOString(),
      duration: 40,
      hangupCause: "NORMAL_CLEARING",
      hangupCauseCode: "16",
      metadata: { gateway: "inlift-crm", call_record_id: String(missedId) }
    },
    `test-hangup-answered-${missedId}`
  );
  const recovered = await readCall(missedId);
  assert.ok(recovered?.answered_at, "hangup com answeredAt precisa marcar atendimento mesmo se o status ainda era ringing");
  assert.equal(recovered?.technical_slug, "answered");
  assert.equal(recovered?.approach_id, null, "ligação atendida não pode registrar sem contato automático");

  const noAnswerId = await insertRingingCall("no-answer");
  await processApi4comWebhook(
    {
      eventType: "channel-hangup",
      id: `call-noanswer-${noAnswerId}`,
      startedAt: new Date(Date.now() - 20_000).toISOString(),
      endedAt: new Date().toISOString(),
      duration: 0,
      hangupCause: "NO_ANSWER",
      metadata: { gateway: "inlift-crm", call_record_id: String(noAnswerId) }
    },
    `test-hangup-noanswer-${noAnswerId}`
  );
  const missed = await readCall(noAnswerId);
  assert.equal(missed?.answered_at, null);
  assert.equal(missed?.technical_slug, "no_answer");

  console.log("ok", { answerId, missedId, noAnswerId });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
