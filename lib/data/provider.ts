/**
 * The `dataProvider` seam (UX_UI_SPEC §4 + ROADMAP Phase 4 §4.2).
 *
 * Every public-read page calls through this module. Phase 1 shipped with
 * `mockProvider`. Phase 4 lights up `dbProvider` against the Postgres queries
 * in `db/queries/*`. Pages don't change  same interface, same shape.
 *
 * The active provider is picked at boot from `SEBENZA_DATA_PROVIDER`:
 *   - `db`   (recommended)         Phase 4+: live Neon + FTS ranking
 *   - `mock` (fallback)            Phase 1-style mock fixtures; useful
 *                                   for off-DB local dev / fixture tests
 *
 * Photo URLs: the DB stores raw Supabase Storage keys; this layer signs
 * them with a short-lived URL before handing to the page. Mock provider
 * passes through the static URL field as-is.
 */
import { mockAnalytics } from "@/lib/mock/analytics";
import { mockProfiles, getProfileByHandle } from "@/lib/mock/profiles";
import { rankProfiles } from "@/lib/mock/helpers";
import type {
  AnalyticsSnapshot,
  PublicProfile,
  SearchFilters,
  SearchResult,
} from "@/lib/mock/types";
import { logAccess } from "@/lib/audit";
import {
  searchProfilesQuery,
  findProfileByHandleQuery,
} from "@/db/queries/profiles";
import { analyticsSnapshotQuery } from "@/db/queries/analytics";
import { signedPhotoUrl } from "@/lib/storage/signed";
import { isStorageAvailable } from "@/lib/storage/backend";

export interface DataProvider {
  /** `offset` skips rows for page 2 onward; a page holds 50.
   *  `recordEvent: false` for pages that LIST people without anyone
   *  having searched (town and profession pages): they must not count
   *  as employer demand. `limit` trims the list. */
  searchProfiles(
    filters: SearchFilters,
    opts?: { offset?: number; recordEvent?: boolean; limit?: number },
  ): Promise<SearchResult>;
  getProfile(handle: string): Promise<PublicProfile | null>;
  getAnalyticsSnapshot(): Promise<AnalyticsSnapshot>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Mock provider  Phase 1 fixtures. Kept as a fallback for off-DB dev.
// ─────────────────────────────────────────────────────────────────────────────

const mockProvider: DataProvider = {
  async searchProfiles(filters, opts) {
    const ranked = rankProfiles(mockProfiles, filters);
    const offset = Math.max(0, opts?.offset ?? 0);
    await logAccess({
      kind: "search.profiles",
      actor: "anonymous",
      meta: { filters, resultCount: ranked.length },
    });
    return {
      total: ranked.length,
      profiles: ranked.slice(offset, offset + (opts?.limit ?? 50)),
    };
  },

  async getProfile(handle) {
    const profile = getProfileByHandle(handle);
    if (profile) {
      await logAccess({
        kind: "profile.view",
        actor: "anonymous",
        subject: handle,
      });
    }
    return profile;
  },

  async getAnalyticsSnapshot() {
    return mockAnalytics;
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// DB provider  Phase 4: real Neon + ranking SQL.
//
// On top of the raw query layer, this provider:
//   - Mints short-lived signed URLs for any photo keys in the payload
//   - Hands logAccess to the query layer (so the audit row carries the
//     same `kind` regardless of which provider is active)
// ─────────────────────────────────────────────────────────────────────────────

const dbProvider: DataProvider = {
  async searchProfiles(filters, opts) {
    const { total, profiles } = await searchProfilesQuery(filters, {
      offset: opts?.offset,
      recordEvent: opts?.recordEvent,
      limit: opts?.limit,
    });
    const signed = await signPhotoUrls(profiles);
    return { total, profiles: signed };
  },

  async getProfile(handle) {
    const profile = await findProfileByHandleQuery(handle);
    if (!profile) return null;
    const [signed] = await signPhotoUrls([profile]);
    return signed ?? profile;
  },

  async getAnalyticsSnapshot() {
    return analyticsSnapshotQuery();
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Photo signing
//
// The DB stores `profilePhotoUrl` as a raw Supabase Storage object key.
// Public read paths swap it for a short-lived signed URL right before the
// payload leaves the server. Done in parallel via Promise.all so the
// overhead is one round-trip regardless of result count.
//
// If Supabase isn't configured (dev without SUPABASE_URL), photo URLs
// degrade to `null` and the Avatar component falls back to initials 
// the page still renders cleanly.
// ─────────────────────────────────────────────────────────────────────────────

async function signPhotoUrls(
  profiles: PublicProfile[],
): Promise<PublicProfile[]> {
  if (!(await isStorageAvailable())) {
    return profiles.map((p) => ({ ...p, profilePhotoUrl: null }));
  }
  return Promise.all(
    profiles.map(async (p) => {
      if (!p.profilePhotoUrl) return { ...p, profilePhotoUrl: null };
      const url = await signedPhotoUrl(p.profilePhotoUrl);
      return { ...p, profilePhotoUrl: url };
    }),
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Selection
// ─────────────────────────────────────────────────────────────────────────────

function selectProvider(): DataProvider {
  // Phase 23.5 ("Truth & Data Integrity")  the DB is the default. The old
  // `?? "mock"` default meant a production deploy that forgot the env var
  // silently served fabricated numbers (48k fake actives) on public pages.
  // Now: default db; `mock` must be EXPLICIT and is refused in production
  // fail loud, never silently fake.
  const choice = process.env.SEBENZA_DATA_PROVIDER ?? "db";
  if (choice === "mock") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "[dataProvider] SEBENZA_DATA_PROVIDER=mock is not allowed in production, fabricated data must never reach users. Set it to 'db'.",
      );
    }
    return mockProvider;
  }
  if (choice !== "db") {
    console.warn(
      `[dataProvider] Unknown SEBENZA_DATA_PROVIDER="${choice}", using db.`,
    );
  }
  return dbProvider;
}

export const dataProvider: DataProvider = selectProvider();
