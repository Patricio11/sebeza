/**
 * 2026-12-07 (security audit): one server-side answer to "may this org
 * member change things?". Viewers are read-only by design, but several
 * actions only checked that the caller belonged to a verified org, so a
 * Viewer could delete confirmed hires, log hires, and send invitations
 * in the organisation's name by calling the action directly.
 *
 * NOT a "use server" module: a helper, never an endpoint.
 */

import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { canEditVacancies, type OrgMemberRole } from "./vacancies-types";

export const READ_ONLY_ROLE_MESSAGE =
  "Your role is read-only. Ask an Owner or Recruiter to make this change.";

export async function memberCanEdit(
  userId: string,
  orgId: string,
): Promise<boolean> {
  const rows = await getDb()
    .select({ role: schema.organizationMembers.role })
    .from(schema.organizationMembers)
    .where(
      and(
        eq(schema.organizationMembers.organizationId, orgId),
        eq(schema.organizationMembers.userId, userId),
        isNull(schema.organizationMembers.suspendedAt),
      ),
    )
    .limit(1);
  return canEditVacancies((rows[0]?.role as OrgMemberRole | undefined) ?? null);
}
