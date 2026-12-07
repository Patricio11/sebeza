"use client";

/**
 * AI drafting for role blueprints (docs/ROLE_BLUEPRINTS_PLAN.md, part 2).
 *
 * Draft one profession, or the next batch that has no blueprint at all.
 * A batch runs one profession at a time and says so as it goes (which one
 * is being written, which landed, which failed and why), and can be
 * stopped. Every draft then waits in ONE list on this page, whatever
 * profession is selected, and opens in the review dialog: untick rows you
 * disagree with, approve (replaces that profession's rows) or reject.
 * Nothing reaches a seeker until Approve. One model call per profession,
 * on click only.
 */

import { useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Loader2,
  X,
  XCircle,
} from "lucide-react";
import { SebenzaStar } from "@/components/ui/SebenzaStar";

import { BrandDialog } from "@/components/ui/BrandDialog";
import { Button } from "@/components/ui/Button";
import {
  approveBlueprintDraft,
  rejectBlueprintDraft,
  requestBlueprintDraft,
} from "@/lib/admin/blueprints";

export interface BlueprintDraftDto {
  id: string;
  professionSlug: string;
  professionLabel: string;
  /** Rows this profession has live right now (approval replaces them). */
  liveRows: number;
  rawModel: string | null;
  createdAt: string;
  payload: {
    core: string[];
    expected: string[];
    tracks: Array<{ name: string; skills: string[] }>;
    proveIt: Record<string, string>;
    newSkills: Array<{ slug: string; label: string; category: string }>;
  };
}

interface Props {
  selected: string;
  selectedLabel: string;
  hasRows: boolean;
  drafts: BlueprintDraftDto[];
  labels: Record<string, string>;
  missing: Array<{ slug: string; label: string }>;
}

interface RunItem {
  slug: string;
  label: string;
  status: "waiting" | "drafting" | "done" | "failed" | "skipped";
  reason?: string;
  draftId?: string;
}

const BATCH = 10;

export function BlueprintDraftPanel({
  selected,
  selectedLabel,
  hasRows,
  drafts,
  labels,
  missing,
}: Props) {
  const router = useRouter();
  const [run, setRun] = useState<RunItem[] | null>(null);
  const [running, setRunning] = useState(false);
  const stop = useRef(false);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const openDraft = drafts.find((d) => d.id === reviewId) ?? null;
  const done = run?.filter((r) => r.status === "done") ?? [];
  const failed = run?.filter((r) => r.status === "failed") ?? [];
  const skipped = run?.filter((r) => r.status === "skipped") ?? [];
  const newIds = new Set(done.map((r) => r.draftId));
  const selectedDraft = drafts.find((d) => d.professionSlug === selected);

  async function start(
    list: Array<{ slug: string; label: string }>,
    openWhenDone: boolean,
  ) {
    if (running || list.length === 0) return;
    stop.current = false;
    setNotice(null);
    setReviewId(null);
    setRunning(true);
    let items: RunItem[] = list.map((p) => ({ ...p, status: "waiting" }));
    setRun(items);
    const patch = (slug: string, next: Partial<RunItem>) => {
      items = items.map((it) => (it.slug === slug ? { ...it, ...next } : it));
      setRun(items);
    };
    let lastDraftId: string | undefined;
    for (const p of list) {
      if (stop.current) {
        patch(p.slug, { status: "skipped" });
        continue;
      }
      patch(p.slug, { status: "drafting" });
      let res: Awaited<ReturnType<typeof requestBlueprintDraft>>;
      try {
        res = await requestBlueprintDraft({ professionSlug: p.slug });
      } catch {
        res = {
          ok: false,
          message: "The request did not complete. Check the connection.",
        };
      }
      if (res.ok) {
        lastDraftId = res.draftId;
        patch(p.slug, { status: "done", draftId: res.draftId });
      } else {
        patch(p.slug, { status: "failed", reason: res.message });
        // The same failure would hit every remaining profession.
        if (res.fatal) stop.current = true;
      }
    }
    setRunning(false);
    router.refresh();
    if (openWhenDone && lastDraftId) setReviewId(lastDraftId);
  }

  return (
    <section
      aria-labelledby="blueprint-drafts-h"
      className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5"
    >
      <h2
        id="blueprint-drafts-h"
        className="flex items-center gap-2 font-display text-lg"
      >
        <SebenzaStar
          className="size-4 text-[color:var(--color-accent)]"
          aria-hidden="true"
        />
        Draft with AI
      </h2>
      <p className="mt-1 max-w-2xl text-xs text-[color:var(--color-ink-soft)]">
        The model picks from the live skill taxonomy (it may propose a few new
        skills), one call per profession, only when you click. Drafts wait in
        the review list below; nothing reaches a seeker until you approve.
        Uses the active provider and the curriculum drafting switch on
        /admin/llm.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={running}
          onClick={() =>
            start([{ slug: selected, label: selectedLabel }], true)
          }
        >
          <SebenzaStar className="size-3.5" aria-hidden="true" />
          {hasRows || selectedDraft
            ? `Redraft ${selectedLabel}`
            : `Draft ${selectedLabel}`}
        </Button>
        {missing.length > 0 && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={running}
            onClick={() => start(missing.slice(0, BATCH), false)}
          >
            Draft the next {Math.min(BATCH, missing.length)} of{" "}
            {missing.length} professions with no blueprint
          </Button>
        )}
        {selectedDraft && !running && (
          <button
            type="button"
            onClick={() => setReviewId(selectedDraft.id)}
            className="inline-flex min-h-9 items-center gap-1 text-sm text-[color:var(--color-brand-strong)] underline underline-offset-4"
          >
            {selectedLabel} has a draft waiting. Review it
          </button>
        )}
      </div>
      {missing.length > 0 && !run && (
        <p className="mt-2 text-xs text-[color:var(--color-ink-soft)]">
          No blueprint yet:{" "}
          {missing
            .slice(0, 8)
            .map((m) => m.label)
            .join(", ")}
          {missing.length > 8 ? ` and ${missing.length - 8} more` : ""}.
        </p>
      )}

      {/* Live progress, then the outcome. */}
      {run && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-4 rounded-[var(--radius-md)] border px-4 py-3 ${
            running
              ? "border-[color:var(--color-hairline)] bg-[color:var(--color-paper)]"
              : failed.length > 0 && done.length === 0
                ? "border-[color:var(--color-danger)] bg-[color:var(--color-paper)]"
                : "border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-[color:var(--color-ink)]">
              {running
                ? `Drafting ${done.length + failed.length + 1} of ${run.length}. Keep this page open.`
                : summary(done.length, failed.length, skipped.length)}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {running && run.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    stop.current = true;
                  }}
                >
                  Stop after this one
                </Button>
              )}
              {!running && done.length > 0 && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    const first = drafts.find((d) => newIds.has(d.id));
                    if (first) setReviewId(first.id);
                  }}
                >
                  Review {done.length === 1 ? "the draft" : "the drafts"}
                </Button>
              )}
              {!running && failed.length + skipped.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    start(
                      [...failed, ...skipped].map((f) => ({
                        slug: f.slug,
                        label: f.label,
                      })),
                      false,
                    )
                  }
                >
                  Try the {failed.length + skipped.length} again
                </Button>
              )}
              {!running && (
                <button
                  type="button"
                  aria-label="Dismiss"
                  onClick={() => setRun(null)}
                  className="inline-flex size-9 items-center justify-center rounded-full text-[color:var(--color-ink-soft)] hover:text-[color:var(--color-ink)]"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {run.map((it) => (
              <li key={it.slug} className="flex items-start gap-2">
                {it.status === "drafting" ? (
                  <Loader2
                    className="mt-0.5 size-4 shrink-0 animate-spin"
                    aria-hidden="true"
                  />
                ) : it.status === "done" ? (
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-[color:var(--color-brand-strong)]"
                    aria-hidden="true"
                  />
                ) : it.status === "failed" ? (
                  <XCircle
                    className="mt-0.5 size-4 shrink-0 text-[color:var(--color-danger)]"
                    aria-hidden="true"
                  />
                ) : (
                  <CircleDashed
                    className="mt-0.5 size-4 shrink-0 text-[color:var(--color-ink-soft)]"
                    aria-hidden="true"
                  />
                )}
                <span className="min-w-0">
                  {it.label}
                  <span className="text-[color:var(--color-ink-soft)]">
                    {it.status === "drafting" && " · writing now"}
                    {it.status === "done" && " · draft ready"}
                    {it.status === "waiting" && " · waiting"}
                    {it.status === "skipped" && " · not attempted"}
                  </span>
                  {it.status === "failed" && (
                    <span className="block text-xs text-[color:var(--color-danger)]">
                      {it.reason}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {notice && (
        <p
          role="status"
          className="mt-4 flex items-start gap-2 rounded-[var(--radius-md)] border border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] px-4 py-3 text-sm"
        >
          <CheckCircle2
            className="mt-0.5 size-4 shrink-0 text-[color:var(--color-brand-strong)]"
            aria-hidden="true"
          />
          {notice}
        </p>
      )}

      <div className="mt-5 border-t border-[color:var(--color-hairline)] pt-4">
        <h3 className="flex items-baseline gap-2 text-[0.7rem] uppercase tracking-[0.2em] text-[color:var(--color-ink)]">
          Drafts waiting for your review
          <span className="tabular text-[color:var(--color-ink-soft)]">
            {drafts.length}
          </span>
        </h3>
        {drafts.length === 0 ? (
          <p className="mt-2 text-sm text-[color:var(--color-ink-soft)]">
            None. Every draft lands here, whichever profession is selected
            below.
          </p>
        ) : (
          <ul className="mt-3 grid gap-2 md:grid-cols-2">
            {drafts.map((d) => {
              const isNew = newIds.has(d.id);
              const nextLevel = d.payload.tracks.reduce(
                (n, t) => n + t.skills.length,
                0,
              );
              return (
                <li
                  key={d.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border bg-[color:var(--color-paper)] p-3 ${
                    isNew
                      ? "border-[color:var(--color-brand)]"
                      : "border-[color:var(--color-hairline)]"
                  }`}
                >
                  <div className="min-w-0 text-sm">
                    <strong className="block">
                      {isNew && (
                        <span className="mr-2 rounded-[var(--radius-pill)] bg-[color:var(--color-brand)] px-2 py-0.5 align-middle text-[0.6rem] uppercase tracking-[0.16em] text-white">
                          New
                        </span>
                      )}
                      {d.professionLabel}
                    </strong>
                    <span className="text-xs text-[color:var(--color-ink-soft)]">
                      {d.payload.core.length} core ·{" "}
                      {d.payload.expected.length} expected · {nextLevel} next
                      level
                      {d.liveRows > 0 ? " · replaces live rows" : ""}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={`Review the draft for ${d.professionLabel}`}
                    onClick={() => setReviewId(d.id)}
                  >
                    Review
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {openDraft && (
        <DraftDialog
          key={openDraft.id}
          draft={openDraft}
          labels={labels}
          position={drafts.findIndex((d) => d.id === openDraft.id)}
          total={drafts.length}
          onGo={(delta) => {
            const i = drafts.findIndex((d) => d.id === openDraft.id) + delta;
            if (drafts[i]) setReviewId(drafts[i]!.id);
          }}
          onClose={() => setReviewId(null)}
          onResolved={(message) => {
            const i = drafts.findIndex((d) => d.id === openDraft.id);
            const next =
              drafts[i + 1] ?? drafts.find((d) => d.id !== openDraft.id);
            setReviewId(next?.id ?? null);
            setNotice(next ? message : `${message} No drafts left to review.`);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}

function Column({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className="border-b border-[color:var(--color-ink)] pb-1 text-[0.72rem] uppercase tracking-[0.22em]">
        {title}
      </h3>
      <p className="mb-1 mt-1.5 text-xs text-[color:var(--color-ink-soft)]">
        {hint}
      </p>
      {children}
    </div>
  );
}

function summary(done: number, failed: number, skipped: number): string {
  const parts: string[] = [];
  if (done > 0)
    parts.push(
      `${done} draft${done === 1 ? "" : "s"} ready. Nothing is live until you review and approve.`,
    );
  if (failed > 0)
    parts.push(
      `${failed} could not be drafted (reason shown next to each).`,
    );
  if (skipped > 0) parts.push(`${skipped} not attempted.`);
  return parts.join(" ");
}

function DraftDialog({
  draft,
  labels,
  position,
  total,
  onGo,
  onClose,
  onResolved,
}: {
  draft: BlueprintDraftDto;
  labels: Record<string, string>;
  position: number;
  total: number;
  onGo: (delta: number) => void;
  onClose: () => void;
  onResolved: (message: string) => void;
}) {
  const [dropped, setDropped] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<null | "approve" | "reject">(null);
  const [error, setError] = useState<string | null>(null);

  const p = draft.payload;
  const label = (slug: string) =>
    labels[slug] ?? p.newSkills.find((s) => s.slug === slug)?.label ?? slug;
  const isNewSkill = (slug: string) =>
    !labels[slug] && p.newSkills.some((s) => s.slug === slug);
  const toggle = (slug: string) =>
    setDropped((d) => {
      const n = new Set(d);
      if (n.has(slug)) n.delete(slug);
      else n.add(slug);
      return n;
    });
  const coreKept = p.core.filter((s) => !dropped.has(s)).length;
  const all = [...p.core, ...p.expected, ...p.tracks.flatMap((t) => t.skills)];
  const kept = all.filter((s) => !dropped.has(s)).length;
  const blocker = coreKept < 3 ? "Keep at least three core skills." : null;

  async function approve() {
    setError(null);
    setBusy("approve");
    const res = await approveBlueprintDraft({
      id: draft.id,
      drop: [...dropped],
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onResolved(
      `Approved. ${draft.professionLabel} now uses this blueprint (${kept} skills). Pick it in the Profession list below to fine-tune rows.`,
    );
  }

  async function reject() {
    setError(null);
    setBusy("reject");
    const res = await rejectBlueprintDraft({ id: draft.id });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onResolved(
      `Rejected the draft for ${draft.professionLabel}. Nothing changed for seekers.`,
    );
  }

  const row = (slug: string) => {
    const off = dropped.has(slug);
    return (
      <li key={slug}>
        <label className="flex min-h-10 cursor-pointer items-start gap-2.5 rounded-[var(--radius-sm)] px-1.5 py-1.5 text-sm hover:bg-[color:var(--color-surface-sunk)]">
          <input
            type="checkbox"
            checked={!off}
            onChange={() => toggle(slug)}
            className="mt-0.5 size-4 shrink-0 accent-[color:var(--color-brand)]"
            aria-label={`Keep ${label(slug)}`}
          />
          <span
            className={
              off ? "text-[color:var(--color-ink-soft)] line-through" : ""
            }
          >
            {label(slug)}
            {isNewSkill(slug) && (
              <span className="ml-1.5 rounded-[var(--radius-pill)] border border-[color:var(--color-accent)] px-1.5 text-[0.6rem] uppercase tracking-[0.14em] text-[color:var(--color-ink)] no-underline">
                new skill
              </span>
            )}
            {p.proveIt[slug] && (
              <span className="block text-xs text-[color:var(--color-ink-soft)]">
                Prove it: {p.proveIt[slug]}
              </span>
            )}
          </span>
        </label>
      </li>
    );
  };

  return (
    <BrandDialog
      open
      onClose={onClose}
      pending={busy !== null}
      maxWidth="wide"
      eyebrow={`AI draft · ${position + 1} of ${total} to review`}
      title={`Proposed blueprint for ${draft.professionLabel}`}
      footer={
        <>
          <button
            type="button"
            disabled={busy !== null}
            onClick={reject}
            className="mr-auto inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-pill)] px-3 text-sm text-[color:var(--color-danger)] hover:bg-[color:var(--color-surface-sunk)] disabled:opacity-50"
          >
            {busy === "reject" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <X className="size-4" aria-hidden="true" />
            )}
            Reject draft
          </button>
          {total > 1 && (
            <>
              <button
                type="button"
                disabled={busy !== null || position === 0}
                onClick={() => onGo(-1)}
                className="inline-flex min-h-10 items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-3 text-xs disabled:opacity-40"
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
                Previous
              </button>
              <button
                type="button"
                disabled={busy !== null || position === total - 1}
                onClick={() => onGo(1)}
                className="inline-flex min-h-10 items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-3 text-xs disabled:opacity-40"
              >
                Later
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </>
          )}
          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={busy !== null || blocker !== null}
            onClick={approve}
          >
            {busy === "approve" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
            Approve {kept} skills
          </Button>
        </>
      }
    >
      <p className="max-w-3xl text-sm text-[color:var(--color-ink-soft)]">
        Written by {draft.rawModel ?? "the model"}, not live. Untick anything
        that does not belong; what stays ticked becomes the blueprint.{" "}
        {draft.liveRows > 0 ? (
          <strong className="text-[color:var(--color-ink)]">
            Approving replaces the {draft.liveRows} rows{" "}
            {draft.professionLabel} has now.
          </strong>
        ) : (
          "This profession has no live rows yet."
        )}
      </p>

      <div className="mt-5 grid gap-6 md:grid-cols-3">
        <Column title="Core" hint="Without these you cannot do the job.">
          <ul>
            {p.core.map(row)}
          </ul>
        </Column>
        <Column title="Expected" hint="Most employers will look for these.">
          <ul>
            {p.expected.map(row)}
          </ul>
        </Column>
        <Column title="Next level" hint="Tracks a seeker can grow into.">
          {p.tracks.length === 0 && (
            <p className="text-sm text-[color:var(--color-ink-soft)]">
              No tracks proposed.
            </p>
          )}
          {p.tracks.map((t) => (
            <div key={t.name} className="mb-3">
              <div className="font-display text-base">{t.name}</div>
              <ul>
                {t.skills.map(row)}
              </ul>
            </div>
          ))}
        </Column>
      </div>

      {p.newSkills.length > 0 && (
        <p className="mt-5 rounded-[var(--radius-sm)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] px-3 py-2 text-sm text-[color:var(--color-ink)]">
          Approving adds {p.newSkills.length === 1 ? "this" : "these"} to the
          skills list (only the ones you keep ticked):{" "}
          {p.newSkills.map((s) => `${s.label} (${s.category})`).join(", ")}.
        </p>
      )}
      {(blocker || error) && (
        <p
          role="alert"
          className="mt-4 rounded-[var(--radius-sm)] border border-[color:var(--color-danger)] px-3 py-2 text-sm text-[color:var(--color-danger)]"
        >
          {error ?? blocker}
        </p>
      )}
    </BrandDialog>
  );
}
