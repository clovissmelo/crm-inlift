import { get, nowIso, run } from "@/lib/db";
import { phoneDigits } from "@/lib/format";
import { reenterProspeccaoProduct } from "@/lib/client-product-prospeccao";
import { getConfiguredC3BdrUserId } from "@/lib/integration-api/c3-bdr-user";
import { createProductOpportunityWithEnrollment } from "@/lib/opportunity-prospection-enroll";
import { returnClientToProspeccaoQueue } from "@/lib/prospeccao-return";
import { reassignPendingFollowUpsForClients } from "@/lib/follow-ups";

export async function assignClientsToC3Ia(input: {
  clientIds: number[];
  productId: number;
  actorUserId: number;
}): Promise<{ updated: number; skipped: Array<{ id: number; reason: string }> }> {
  const c3BdrId = await getConfiguredC3BdrUserId();
  if (!c3BdrId) {
    throw new Error("Configure a BDR IA em Admin → Integração API (3C).");
  }

  const product = await get<{ id: number; name: string }>("SELECT id, name FROM products WHERE id = @id", {
    id: input.productId
  });
  if (!product) throw new Error("Produto não encontrado.");

  const now = nowIso();
  const skipped: Array<{ id: number; reason: string }> = [];
  const succeededIds: number[] = [];
  let updated = 0;

  const logRows = await run(
    `
      INSERT INTO bdr_transfer_logs (from_bdr_user_id, to_bdr_user_id, transferred_by_user_id, client_count, created_at)
      VALUES (NULL, @toBdr, @byUser, @count, @createdAt)
    `,
    {
      toBdr: c3BdrId,
      byUser: input.actorUserId,
      count: input.clientIds.length,
      createdAt: now
    }
  );
  const logId = logRows.lastInsertRowid;

  for (const clientId of input.clientIds) {
    const client = await get<{ id: number; bdr_user_id: number | null }>(
      "SELECT id, bdr_user_id FROM clients WHERE id = @id",
      { id: clientId }
    );
    if (!client) {
      skipped.push({ id: clientId, reason: "Cliente não encontrado." });
      continue;
    }

    const contactRow = await get<{ phones: string | null; whatsapps: string | null }>(
      `
        SELECT
          string_agg(DISTINCT contacts.phone, ',') AS phones,
          string_agg(DISTINCT contacts.whatsapp, ',') AS whatsapps
        FROM contacts
        WHERE contacts.client_id = @clientId
      `,
      { clientId }
    );
    const digitList = `${contactRow?.phones ?? ""},${contactRow?.whatsapps ?? ""}`
      .split(",")
      .map((p) => phoneDigits(p))
      .filter((d) => d.length >= 10);
    const hasPhone = digitList.length > 0;
    if (!hasPhone) {
      skipped.push({ id: clientId, reason: "Sem telefone para discagem." });
      continue;
    }

    await run(
      `
        INSERT INTO client_products (client_id, product_id)
        VALUES (@clientId, @productId)
        ON CONFLICT (client_id, product_id) DO NOTHING
      `,
      { clientId, productId: input.productId }
    );

    const hasOpp = await get<{ ok: number }>(
      `
        SELECT 1 AS ok FROM opportunities
        WHERE client_id = @clientId AND product_id = @productId
        LIMIT 1
      `,
      { clientId, productId: input.productId }
    );

    if (!hasOpp) {
      await createProductOpportunityWithEnrollment({
        client_id: clientId,
        product_id: input.productId,
        title: "",
        origin_bdr_user_id: c3BdrId,
        owner_user_id: c3BdrId,
        created_by_user_id: input.actorUserId,
        enrollment: "prospection"
      });
    } else {
      await reenterProspeccaoProduct(clientId, input.productId);
      await run(
        `
          UPDATE opportunities SET
            owner_user_id = @bdr,
            origin_bdr_user_id = COALESCE(origin_bdr_user_id, @bdr),
            updated_at = @now,
            row_version = row_version + 1
          WHERE client_id = @clientId AND product_id = @productId AND outcome = 'open'
        `,
        { clientId, productId: input.productId, bdr: c3BdrId, now }
      );
      await returnClientToProspeccaoQueue(clientId, input.actorUserId, input.productId, c3BdrId);
    }

    await run(
      `
        UPDATE clients SET
          bdr_user_id = @bdr,
          in_prospeccao_queue = true,
          updated_at = @now
        WHERE id = @clientId
      `,
      { clientId, bdr: c3BdrId, now }
    );

    if (logId) {
      await run("INSERT INTO bdr_transfer_log_clients (log_id, client_id) VALUES (@logId, @clientId)", {
        logId,
        clientId
      });
    }

    updated += 1;
    succeededIds.push(clientId);
  }

  if (succeededIds.length > 0) {
    await reassignPendingFollowUpsForClients(succeededIds, c3BdrId);
  }

  return { updated, skipped };
}