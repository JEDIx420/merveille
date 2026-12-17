import { atomicGuard } from "@/server/db/atomic";
import { assertProjectOrganisation } from "@/server/auth/policy";
import { ArchiveService } from "../archive/service";
import { canReadFile, validateAttachment } from "@/server/files/visibility";
/**
 * Domain service for manual K-SMART practice records and permit milestones.
 * Enforces manual practice tracking with explicit dates and selective client sharing (AC-025, AC-026).
 * No automated government polling, scraping, or legal validity assertions.
 */

import { D1Database } from "@cloudflare/workers-types";
import { UserPrincipal } from "../../auth/principal";
import {
  assertProjectAccess,
  canReadInternalNotes,
  canPublishProjectUpdates,
  AuthorizationError,
} from "../../auth/policy";

export type MilestoneType = "SANCTION" | "COMPLETION";
export type TrackingLabel =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "AWAITING_RESPONSE"
  | "FOLLOW_UP_NEEDED"
  | "RECORDED_COMPLETE";

export interface RecordObservationParams {
  projectId?: string;
  replaces?: string;
  milestoneId: string;
  observedStatusText: string;
  decisionDate?: string; // YYYY-MM-DD
  lastCheckedDate: string; // YYYY-MM-DD
  sourceDescription: string;
  referenceUrl?: string;
  staffNotes?: string;
  files?: Array<{ fileId: string; isClientShared: boolean }>;
}

export interface ReviewSharingParams {
  observationId: string;
  decision: "APPROVE" | "RETURN";
  feedback?: string;
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export class PermitsService {
  /**
   * Ensure standard sanction and completion milestones exist for a project.
   */
  static async ensureMilestones(
    db: D1Database,
    orgId: string,
    projectId: string,
  ) {
    const types: MilestoneType[] = ["SANCTION", "COMPLETION"];
    for (const t of types) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO ksmart_milestones (
            id, org_id, project_id, milestone_type, tracking_label,
            current_published_observation_id, created_at
          ) VALUES (?, ?, ?, ?, 'NOT_STARTED', NULL, ?)`,
        )
        .bind(generateId("ksm"), orgId, projectId, t, Date.now())
        .run();
    }
  }

  /**
   * Update milestone metadata (application number / tracking label).
   */
  static async updateMilestone(
    db: D1Database,
    principal: UserPrincipal,
    params: {
      milestoneId: string;
      applicationReference?: string;
      trackingLabel?: TrackingLabel;
    },
  ) {
    const milestone = (await db
      .prepare(`SELECT * FROM ksmart_milestones WHERE id = ?`)
      .bind(params.milestoneId)
      .first()) as any;

    if (!milestone) throw new Error("Milestone not found");
    assertProjectAccess(principal, milestone.project_id);
    await assertProjectOrganisation(db, principal, milestone.project_id);

    if (!canReadInternalNotes(principal, milestone.project_id)) {
      throw new AuthorizationError(
        "Clients and consultants cannot edit permit milestones",
        "FORBIDDEN",
      );
    }

    if (params.applicationReference !== undefined) {
      await db
        .prepare(
          `UPDATE ksmart_milestones SET application_reference = ? WHERE id = ?`,
        )
        .bind(params.applicationReference, params.milestoneId)
        .run();
    }

    if (params.trackingLabel !== undefined) {
      await db
        .prepare(`UPDATE ksmart_milestones SET tracking_label = ? WHERE id = ?`)
        .bind(params.trackingLabel, params.milestoneId)
        .run();
    }

    return { milestoneId: params.milestoneId };
  }

  /**
   * Record a manual permit observation (AC-025).
   * Internal staff records what was observed and last checked date.
   */
  static async recordObservation(
    db: D1Database,
    principal: UserPrincipal,
    params: RecordObservationParams,
  ) {
    const milestone = (await db
      .prepare(`SELECT * FROM ksmart_milestones WHERE id = ?`)
      .bind(params.milestoneId)
      .first()) as any;

    if (!milestone) throw new Error("Milestone not found");
    assertProjectAccess(principal, milestone.project_id);
    await assertProjectOrganisation(db, principal, milestone.project_id);

    if (!canReadInternalNotes(principal, milestone.project_id)) {
      throw new AuthorizationError(
        "Clients and consultants cannot record permit observations",
        "FORBIDDEN",
      );
    }

    if (params.projectId && params.projectId !== milestone.project_id)
      throw new AuthorizationError(
        "Choose a milestone in this project.",
        "CROSS_PROJECT_DENIED",
      );
    if (
      !params.observedStatusText?.trim() ||
      !params.sourceDescription?.trim() ||
      !/^\d{4}-\d{2}-\d{2}$/.test(params.lastCheckedDate) ||
      (params.referenceUrl && !/^https?:\/\//i.test(params.referenceUrl)) ||
      (params.files &&
        (!Array.isArray(params.files) || params.files.length > 10))
    )
      throw new AuthorizationError(
        "Check the status, date, source and attachments.",
        "INVALID_INPUT",
      );
    await ArchiveService.assertProjectNotArchived(db, milestone.project_id);
    const now = Date.now();
    const observationId = generateId("kso");
    const batch = [this.writable(db, principal, milestone.project_id)];
    if (params.replaces) {
      batch.push(
        ...(await this.retract(
          db,
          principal,
          milestone.project_id,
          params.replaces,
          params.milestoneId,
          observationId,
        )),
      );
    }
    batch.push(
      db
        .prepare(
          `INSERT INTO ksmart_observations (
          id, milestone_id, observed_status_text, decision_date,
          last_checked_date, source_description, reference_url,
          staff_notes, recorded_by_user_id, sharing_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'INTERNAL', ?)`,
        )
        .bind(
          observationId,
          params.milestoneId,
          params.observedStatusText.trim(),
          params.decisionDate || null,
          params.lastCheckedDate,
          params.sourceDescription.trim(),
          params.referenceUrl || null,
          params.staffNotes || null,
          principal.id,
          now,
        ),
    );
    if (params.replaces) {
      // Retain the original evidence, including any internal-only restrictions.
      batch.push(
        db
          .prepare(
            `INSERT INTO ksmart_observation_files
        (id, observation_id, file_id, is_client_shared, created_at)
        SELECT lower(hex(randomblob(16))), ?, file_id, is_client_shared, ?
        FROM ksmart_observation_files WHERE observation_id = ?`,
          )
          .bind(observationId, now, params.replaces),
      );
    }
    for (const f of params.files ?? []) {
      const file = await validateAttachment(
        db,
        principal,
        f.fileId,
        milestone.project_id,
        "PERMIT",
      );
      batch.push(
        atomicGuard(
          db,
          "EXISTS(SELECT 1 FROM files WHERE id=? AND org_id=? AND project_id=? AND status='READY' AND (is_referenced=0 OR reference_type='PERMIT'))",
          [f.fileId, principal.orgId, milestone.project_id],
        ),
        db
          .prepare(
            `INSERT INTO ksmart_observation_files
          (id, observation_id, file_id, is_client_shared, created_at) VALUES (?, ?, ?, ?, ?)`,
          )
          .bind(
            generateId("ksof"),
            observationId,
            f.fileId,
            f.isClientShared === true && !file.is_internal_only ? 1 : 0,
            now,
          ),
        db
          .prepare(
            "UPDATE files SET is_referenced=1,reference_type='PERMIT' WHERE id=?",
          )
          .bind(f.fileId),
      );
    }
    await db.batch(batch);

    return {
      observationId,
      milestoneId: params.milestoneId,
      status: "INTERNAL",
    };
  }

  private static writable(
    db: D1Database,
    principal: UserPrincipal,
    projectId: string,
  ) {
    return atomicGuard(
      db,
      "EXISTS(SELECT 1 FROM projects WHERE id=? AND org_id=? AND is_archived=0)",
      [projectId, principal.orgId],
    );
  }

  // A correction creates a new private record. A published entry can only be
  // withdrawn explicitly by its manager, never replaced in place.
  private static async retract(
    db: D1Database,
    principal: UserPrincipal,
    projectId: string,
    id: string,
    milestoneId: string,
    replacement?: string,
  ) {
    const obs = await db
      .prepare(
        `SELECT o.recorded_by_user_id,o.sharing_status
      FROM ksmart_observations o JOIN ksmart_milestones m ON m.id=o.milestone_id
      WHERE o.id=? AND m.id=? AND m.project_id=? AND m.org_id=?`,
      )
      .bind(id, milestoneId, projectId, principal.orgId)
      .first<{ recorded_by_user_id: string; sharing_status: string }>();
    const manager = canPublishProjectUpdates(principal, projectId);
    if (
      !obs ||
      (!manager &&
        (obs.recorded_by_user_id !== principal.id ||
          !canReadInternalNotes(principal, projectId)))
    )
      throw new AuthorizationError(
        "Only the author or assigned manager can change this entry.",
        "FORBIDDEN",
      );
    if (obs.sharing_status === "SHARED" && (!manager || replacement))
      throw new AuthorizationError(
        "The manager must withdraw a published record first.",
        "FORBIDDEN",
      );
    if (obs.sharing_status === "RETRACTED")
      throw new AuthorizationError(
        "This entry has already been removed.",
        "CONFLICT",
      );
    return [
      atomicGuard(
        db,
        "EXISTS(SELECT 1 FROM ksmart_observations WHERE id=? AND milestone_id=? AND sharing_status=?)",
        [id, milestoneId, obs.sharing_status],
      ),
      db
        .prepare(
          "UPDATE ksmart_observations SET sharing_status='RETRACTED' WHERE id=?",
        )
        .bind(id),
      db
        .prepare(
          "UPDATE ksmart_milestones SET current_published_observation_id=NULL WHERE id=? AND current_published_observation_id=?",
        )
        .bind(milestoneId, id),
      db
        .prepare(
          `INSERT INTO audit_events (id,org_id,actor_id,entity_type,entity_id,action,scope,old_state,new_state,created_at)
        VALUES (?,?,?,'PERMIT_OBSERVATION',?,?,'PROJECT',?,?,?)`,
        )
        .bind(
          crypto.randomUUID(),
          principal.orgId,
          principal.id,
          id,
          replacement ? "PERMIT_CORRECTED" : "PERMIT_REMOVED",
          JSON.stringify({ status: obs.sharing_status }),
          JSON.stringify({ status: "RETRACTED", replacement }),
          Date.now(),
        ),
    ];
  }

  static async removeObservation(
    db: D1Database,
    principal: UserPrincipal,
    projectId: string,
    milestoneId: string,
    id: string,
  ) {
    assertProjectAccess(principal, projectId);
    await ArchiveService.assertProjectNotArchived(db, projectId);
    await db.batch([
      this.writable(db, principal, projectId),
      ...(await this.retract(db, principal, projectId, id, milestoneId)),
    ]);
    return { observationId: id, sharingStatus: "RETRACTED" };
  }

  /**
   * Submit observation for manager sharing review.
   */
  static async submitObservationForSharing(
    db: D1Database,
    principal: UserPrincipal,
    observationId: string,
  ) {
    const obs = (await db
      .prepare(
        `SELECT ko.*, km.project_id
         FROM ksmart_observations ko
         JOIN ksmart_milestones km ON ko.milestone_id = km.id
         WHERE ko.id = ?`,
      )
      .bind(observationId)
      .first()) as any;

    if (!obs) throw new Error("Observation not found");
    assertProjectAccess(principal, obs.project_id);
    await assertProjectOrganisation(db, principal, obs.project_id);

    if (!canReadInternalNotes(principal, obs.project_id)) {
      throw new AuthorizationError(
        "Clients and consultants cannot submit observations for sharing",
        "FORBIDDEN",
      );
    }

    if (!["INTERNAL", "RETURNED"].includes(obs.sharing_status))
      throw new AuthorizationError(
        "Only internal entries can be submitted.",
        "INVALID_STATE",
      );
    await db.batch([
      this.writable(db, principal, obs.project_id),
      atomicGuard(
        db,
        "EXISTS(SELECT 1 FROM ksmart_observations WHERE id=? AND sharing_status IN ('INTERNAL','RETURNED'))",
        [observationId],
      ),
      db
        .prepare(
          "UPDATE ksmart_observations SET sharing_status='SUBMITTED_FOR_SHARING' WHERE id=?",
        )
        .bind(observationId),
    ]);
    return { observationId, sharingStatus: "SUBMITTED_FOR_SHARING" };
  }

  /**
   * Review observation sharing (manager gate) (AC-026).
   */
  static async reviewObservationSharing(
    db: D1Database,
    principal: UserPrincipal,
    params: ReviewSharingParams,
  ) {
    const obs = (await db
      .prepare(
        `SELECT ko.*, km.project_id, km.id as milestone_id
         FROM ksmart_observations ko
         JOIN ksmart_milestones km ON ko.milestone_id = km.id
         WHERE ko.id = ?`,
      )
      .bind(params.observationId)
      .first()) as any;

    if (!obs) throw new Error("Observation not found");

    if (!canPublishProjectUpdates(principal, obs.project_id)) {
      throw new AuthorizationError(
        "Only managers can review and share permit observations",
        "FORBIDDEN",
      );
    }

    await ArchiveService.assertProjectNotArchived(db, obs.project_id);
    if (obs.sharing_status !== "SUBMITTED_FOR_SHARING")
      throw new AuthorizationError(
        "Submit this record for sharing review first.",
        "INVALID_STATE",
      );
    const now = Date.now();

    const plan = [
      this.writable(db, principal, obs.project_id),
      atomicGuard(
        db,
        "EXISTS(SELECT 1 FROM ksmart_observations WHERE id=? AND sharing_status='SUBMITTED_FOR_SHARING')",
        [params.observationId],
      ),
    ];
    if (params.decision === "APPROVE") {
      await db.batch([
        ...plan,
        db
          .prepare(
            "UPDATE ksmart_observations SET sharing_status='SHARED',shared_at=?,shared_by_user_id=? WHERE id=?",
          )
          .bind(now, principal.id, params.observationId),
        db
          .prepare(
            "UPDATE ksmart_milestones SET current_published_observation_id=? WHERE id=?",
          )
          .bind(params.observationId, obs.milestone_id),
      ]);
      return { observationId: params.observationId, sharingStatus: "SHARED" };
    }
    if (params.decision !== "RETURN")
      throw new AuthorizationError(
        "Choose a review decision.",
        "INVALID_INPUT",
      );
    await db.batch([
      ...plan,
      db
        .prepare(
          "UPDATE ksmart_observations SET sharing_status='RETURNED',manager_feedback=? WHERE id=?",
        )
        .bind(params.feedback || null, params.observationId),
    ]);
    return { observationId: params.observationId, sharingStatus: "RETURNED" };
  }

  /**
   * Get permit milestones and observations for a project (AC-025, AC-026).
   * External users see ONLY manager-approved shared observations and ONLY shared files.
   * Internal users see full history, internal notes, and sensitive evidence.
   */
  static async getProjectPermits(
    db: D1Database,
    principal: UserPrincipal,
    projectId: string,
  ) {
    assertProjectAccess(principal, projectId);
    await assertProjectOrganisation(db, principal, projectId);

    const isInternal = canReadInternalNotes(principal, projectId);

    const milestoneRows = (await db
      .prepare(
        `SELECT * FROM ksmart_milestones WHERE project_id = ? AND org_id = ? ORDER BY milestone_type ASC`,
      )
      .bind(projectId, principal.orgId)
      .all()) as any;

    const milestones = milestoneRows.results || [];

    if (!isInternal) {
      // Client/Consultant view: only published observation & client-shared files
      const result = [];
      for (const m of milestones) {
        if (!m.current_published_observation_id) {
          result.push({
            milestoneId: m.id,
            milestoneType: m.milestone_type,
            applicationReference: m.application_reference,
            hasPublishedRecord: false,
            trackingNotice:
              "No published permit status yet for this milestone.",
          });
          continue;
        }

        const pubObs = (await db
          .prepare(
            `SELECT ko.id, ko.observed_status_text, ko.decision_date,
                    ko.last_checked_date, ko.source_description, ko.reference_url,
                    ko.shared_at, u.display_name as recorded_by_name
             FROM ksmart_observations ko
             JOIN users u ON ko.recorded_by_user_id = u.id
             WHERE ko.id = ? AND ko.milestone_id = ? AND ko.sharing_status = 'SHARED'`,
          )
          .bind(m.current_published_observation_id, m.id)
          .first()) as any;

        if (!pubObs) {
          result.push({
            milestoneId: m.id,
            milestoneType: m.milestone_type,
            applicationReference: m.application_reference,
            hasPublishedRecord: false,
            trackingNotice:
              "No published permit status yet for this milestone.",
          });
          continue;
        }

        // A shared observation does not make private evidence public. Avoid a
        // per-file read for ordinary permit files, and let the download policy
        // resolve files with higher-priority drawing or update links.
        const files = (await db
          .prepare(
            `SELECT f.id, f.file_name, f.size_bytes, f.mime_type, f.org_id, f.project_id,
                    f.is_internal_only, f.status, f.reference_type,
                    EXISTS (SELECT 1 FROM drawing_versions d WHERE d.file_id=f.id OR d.cad_file_id=f.id)
                    OR EXISTS (SELECT 1 FROM update_attachments a WHERE a.file_id=f.id) AS linked
             FROM ksmart_observation_files kof
             JOIN files f ON kof.file_id = f.id
             WHERE kof.observation_id = ? AND kof.is_client_shared = 1
               AND f.project_id=? AND f.org_id=? AND f.status='READY' AND f.is_internal_only=0
               AND COALESCE(f.reference_type,'') NOT IN ('DRAWING','RECEIPT','BANK_EVIDENCE','PAYROLL','SALARY','INVOICE')
               AND NOT EXISTS (SELECT 1 FROM receipts r WHERE r.evidence_file_id=f.id)
               AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.evidence_file_id=f.id)
               AND NOT EXISTS (SELECT 1 FROM consultant_bills b WHERE b.evidence_file_id=f.id)`,
          )
          .bind(pubObs.id, projectId, principal.orgId)
          .all()) as any;
        const sharedFiles = [];
        for (const file of files.results || []) {
          if (file.linked && !(await canReadFile(db, principal, file)))
            continue;
          const { id, file_name, size_bytes, mime_type } = file;
          sharedFiles.push({ id, file_name, size_bytes, mime_type });
        }

        result.push({
          milestoneId: m.id,
          milestoneType: m.milestone_type,
          applicationReference: m.application_reference,
          hasPublishedRecord: true,
          statusText: pubObs.observed_status_text,
          decisionDate: pubObs.decision_date,
          lastCheckedDate: pubObs.last_checked_date,
          recordedByName: pubObs.recorded_by_name,
          sourceDescription: pubObs.source_description,
          referenceUrl: pubObs.reference_url,
          sharedAt: pubObs.shared_at,
          recordStatement: `Recorded by ${pubObs.recorded_by_name} · Last checked ${pubObs.last_checked_date}`,
          disclaimer:
            "Manual practice record entered by team · Not an automated government verification",
          files: sharedFiles,
        });
      }
      return result;
    }

    // Internal view: full timeline and all attachments
    const result = [];
    for (const m of milestones) {
      const obsRows = (await db
        .prepare(
          `SELECT ko.*, u.display_name as recorded_by_name, sm.display_name as shared_by_name
           FROM ksmart_observations ko
           JOIN users u ON ko.recorded_by_user_id = u.id
           LEFT JOIN users sm ON ko.shared_by_user_id = sm.id
           WHERE ko.milestone_id = ?
           ORDER BY ko.created_at DESC`,
        )
        .bind(m.id)
        .all()) as any;

      const observations = obsRows.results || [];
      for (const obs of observations) {
        const fileRows = (await db
          .prepare(
            `SELECT f.id, f.file_name, f.size_bytes, f.mime_type, kof.is_client_shared
             FROM ksmart_observation_files kof
             JOIN files f ON kof.file_id = f.id
             WHERE kof.observation_id = ? AND f.project_id = ? AND f.org_id = ?`,
          )
          .bind(obs.id, projectId, principal.orgId)
          .all()) as any;
        obs.files = fileRows.results || [];
      }

      result.push({
        milestoneId: m.id,
        milestoneType: m.milestone_type,
        applicationReference: m.application_reference,
        trackingLabel: m.tracking_label,
        currentPublishedObservationId: m.current_published_observation_id,
        observations,
      });
    }

    return result;
  }
}
