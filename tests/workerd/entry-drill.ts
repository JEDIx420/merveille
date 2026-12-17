import {
  initUploadSession,
  uploadPart,
  completeUploadSession,
} from "../../src/server/files/service";
import { createEnquiry } from "../../src/server/domain/enquiries/service";
import {
  listLeads,
  moveLeadToTrash,
} from "../../src/server/domain/enquiries/leads-service";
import { PermitsService } from "../../src/server/domain/permits/service";
import type { UserPrincipal } from "../../src/server/auth/principal";

export async function entryDrill(
  db: D1Database,
  files: R2Bucket,
  admin: UserPrincipal,
  staff: UserPrincipal,
  projectId: string,
  passed: string[],
) {
  const input = {
    requestKey: crypto.randomUUID(),
    contactName: "Fictional entry",
    contactEmail: "sample@example.invalid",
    siteLocation: "Sample",
  };
  const [first, replay] = await Promise.all([
    createEnquiry(admin, input, db),
    createEnquiry(admin, input, db),
  ]);
  if (first.id !== replay.id)
    throw new Error("Double submit created two enquiries");
  await moveLeadToTrash(admin, db, first.id, 1, false);
  if (
    !(await listLeads(admin, db, { filter: "TRASH" })).some(
      (lead) => lead.id === first.id,
    )
  )
    throw new Error("Missing trashed entry");
  await moveLeadToTrash(admin, db, first.id, 2, true);
  passed.push("D1 concurrent enquiry retry and reversible duplicate removal");
  const chunk = new TextEncoder().encode(
    "%PDF-1.4\n% fictional evidence\n%%EOF",
  );
  const upload = async (drawing: boolean) => {
    const { sessionId } = await initUploadSession(
      staff,
      {
        projectId,
        fileName: drawing ? "plan.pdf" : "permit.pdf",
        mimeType: "application/pdf",
        fileClass: "PDF",
        sizeBytes: chunk.byteLength,
        isInternalOnly: !drawing,
        referenceType: drawing ? "DRAWING" : "GENERAL",
      },
      db,
      files,
    );
    const part = await uploadPart(
      staff,
      { sessionId, partNumber: 1, chunk },
      db,
      files,
    );
    const result = await completeUploadSession(
      staff,
      { sessionId, parts: [part] },
      db,
      files,
    );
    const object = await files.get(result.storageKey);
    if (
      !result.fileId ||
      !object ||
      (await object.text()) !== new TextDecoder().decode(chunk)
    )
      throw new Error("Upload body or reference not preserved");
    return result.fileId;
  };
  await upload(true);
  const fileId = await upload(false);
  await PermitsService.ensureMilestones(db, staff.orgId, projectId);
  const [firstMilestone] = await PermitsService.getProjectPermits(
    db,
    staff,
    projectId,
  );
  const record = {
    milestoneId: firstMilestone.milestoneId,
    observedStatusText: "Initial",
    lastCheckedDate: "2026-12-17",
    sourceDescription: "Manual check",
  };
  const original = await PermitsService.recordObservation(db, staff, {
    ...record,
    files: [{ fileId, isClientShared: false }],
  });
  const correction = await PermitsService.recordObservation(db, staff, {
    ...record,
    observedStatusText: "Corrected",
    replaces: original.observationId,
  });
  if (
    !(await db
      .prepare(
        "SELECT id FROM ksmart_observation_files WHERE observation_id=? AND file_id=? AND is_client_shared=0",
      )
      .bind(correction.observationId, fileId)
      .first())
  )
    throw new Error("Correction lost internal permit evidence");
  await PermitsService.removeObservation(
    db,
    staff,
    projectId,
    record.milestoneId,
    correction.observationId,
  );
  passed.push(
    "Local R2 drawing and permit multipart bytes, private correction and removal in D1",
  );
}
