"use client";

/**
 * Phase 18.2 ("Living Learning Catalog") - the editorial admin island.
 *
 * A "Needs re-verification" rail (the freshness heartbeat made actionable)
 * over the full list of paths. Every path opens in ONE review dialog: all
 * its details, editable, the course link to check, and the actions (save,
 * save and mark verified, remove). Opened from the rail, the dialog walks
 * the stale paths one after another, so re-verifying five is one sitting.
 */

import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Link2Off,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";

import { BrandDialog } from "@/components/ui/BrandDialog";
import { Button } from "@/components/ui/Button";
import {
  createLearningPath,
  restoreLearningPath,
  softDeleteLearningPath,
  updateLearningPath,
  type PathInput,
} from "@/lib/admin/learning-paths";
import {
  LearningPathFields,
  safeHttpUrl,
  splitSkillNames,
  type PathFormState,
  type SkillOption,
} from "@/components/feature/admin/LearningPathFields";

export interface AdminPathDto {
  id: string;
  title: string;
  provider: string;
  providerKind: string;
  cost: string;
  costNote: string | null;
  outcome: string;
  durationWeeks: number;
  unlocksSkills: string[];
  /** Names in unlocksSkills that are not skills in the taxonomy. */
  unlinkedSkills?: string[];
  national: boolean;
  url: string | null;
  sebenzaReviewed: boolean;
  lastVerifiedAt: string | null;
  reviewCount: number;
  recommendCount: number;
  deleted: boolean;
  stale: boolean;
}

type Open =
  | { kind: "add" }
  | { kind: "path"; id: string; fromRail: boolean }
  | null;

export function LearningPathsManager({
  paths,
  skills,
}: {
  paths: AdminPathDto[];
  skills: SkillOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const stale = paths.filter((p) => p.stale);
  const current =
    open?.kind === "path" ? paths.find((p) => p.id === open.id) : undefined;

  function quick(fn: () => Promise<unknown>, done: string) {
    setNotice(null);
    startTransition(async () => {
      await fn();
      setNotice(done);
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      {notice && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] px-4 py-3 text-sm text-[color:var(--color-ink)]"
        >
          <CheckCircle2
            className="mt-0.5 size-4 shrink-0 text-[color:var(--color-brand-strong)]"
            aria-hidden="true"
          />
          {notice}
        </p>
      )}

      {/* Needs re-verification rail */}
      <section>
        <div className="mb-3 flex items-center gap-2 border-b-2 border-[color:var(--color-ink)] pb-2">
          <AlertTriangle
            className="size-4 text-[color:var(--color-accent)]"
            aria-hidden="true"
          />
          <h2 className="font-display text-lg">Needs re-verification</h2>
          <span className="font-display tabular text-sm text-[color:var(--color-ink-soft)]">
            {stale.length}
          </span>
        </div>
        {stale.length === 0 ? (
          <p className="text-sm text-[color:var(--color-ink-soft)]">
            Every live path was re-verified within the last 90 days.
          </p>
        ) : (
          <>
            <p className="mb-3 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
              These have not been checked in 90 days. Open each one, follow the
              course link, fix anything that changed, then mark it verified.
            </p>
            <ul className="space-y-2">
              {stale.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent)]/[0.06] p-3"
                >
                  <div className="min-w-0 text-sm">
                    <strong className="block">{p.title}</strong>
                    <span className="text-[color:var(--color-ink-soft)]">
                      {p.provider}
                      {" · "}
                      {p.lastVerifiedAt
                        ? `last verified ${formatDate(p.lastVerifiedAt)}`
                        : "never verified"}
                      {!p.url && " · no course link"}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setNotice(null);
                      setOpen({ kind: "path", id: p.id, fromRail: true });
                    }}
                  >
                    Review and verify
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Add */}
      <section>
        <button
          type="button"
          onClick={() => {
            setNotice(null);
            setOpen({ kind: "add" });
          }}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] px-4 text-sm hover:bg-[color:var(--color-surface-sunk)]"
        >
          <Plus className="size-4" aria-hidden="true" />
          Add a learning path
        </button>
      </section>

      {/* Full list */}
      <section>
        <h2 className="mb-3 border-b-2 border-[color:var(--color-ink)] pb-2 font-display text-lg">
          All paths{" "}
          <span className="font-display tabular text-sm text-[color:var(--color-ink-soft)]">
            {paths.length}
          </span>
        </h2>
        <ul className="space-y-3">
          {paths.map((p) => (
            <li
              key={p.id}
              className={`rounded-[var(--radius-md)] border p-4 ${
                p.deleted
                  ? "border-dashed border-[color:var(--color-hairline)] opacity-60"
                  : "border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[0.6rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
                    <span>{p.providerKind}</span>
                    <span>·</span>
                    <span>{p.cost}</span>
                    {p.stale && (
                      <span className="text-[color:var(--color-accent)]">
                        · stale
                      </span>
                    )}
                    {p.deleted && <span>· removed</span>}
                  </div>
                  <h3 className="font-display text-base">{p.title}</h3>
                  <p className="text-sm text-[color:var(--color-ink-soft)]">
                    {p.provider}
                  </p>
                  {!p.deleted && (p.unlinkedSkills?.length ?? 0) > 0 && (
                    <p className="mt-1 max-w-xl rounded-[var(--radius-sm)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] px-2 py-1 text-xs text-[color:var(--color-ink)]">
                      Not linked to a skill: {p.unlinkedSkills!.join(", ")}.
                      Seekers only see a course when its skill names match the
                      skills list exactly. Open it to fix.
                    </p>
                  )}
                  <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]">
                    {p.reviewCount > 0
                      ? `${p.recommendCount}/${p.reviewCount} recommend`
                      : "no reviews yet"}
                    {", "}
                    {p.lastVerifiedAt
                      ? `verified ${formatDate(p.lastVerifiedAt)}`
                      : "never verified"}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  {!p.deleted && (
                    <>
                      <RowBtn
                        label="Open"
                        srLabel={`Open ${p.title}`}
                        icon={<ChevronRight className="size-3.5" />}
                        pending={pending}
                        onClick={() => {
                          setNotice(null);
                          setOpen({ kind: "path", id: p.id, fromRail: false });
                        }}
                      />
                      <RowBtn
                        label="Remove"
                        icon={<Trash2 className="size-3.5" />}
                        pending={pending}
                        onClick={() =>
                          quick(
                            () => softDeleteLearningPath(p.id),
                            `Removed "${p.title}". Seekers no longer see it. Restore it from this list any time.`,
                          )
                        }
                      />
                    </>
                  )}
                  {p.deleted && (
                    <RowBtn
                      label="Restore"
                      icon={<RotateCcw className="size-3.5" />}
                      pending={pending}
                      onClick={() =>
                        quick(
                          () => restoreLearningPath(p.id),
                          `Restored "${p.title}".`,
                        )
                      }
                    />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {open?.kind === "add" && (
        <PathDialog
          key="add"
          skills={skills}
          onClose={() => setOpen(null)}
          onDone={(message) => {
            setOpen(null);
            setNotice(message);
            router.refresh();
          }}
        />
      )}
      {open?.kind === "path" && current && (
        <PathDialog
          key={current.id}
          path={current}
          skills={skills}
          queue={open.fromRail ? stale.map((s) => s.id) : undefined}
          onGo={(id) => setOpen({ kind: "path", id, fromRail: true })}
          onClose={() => setOpen(null)}
          onDone={(message, nextId) => {
            setNotice(message);
            setOpen(
              nextId ? { kind: "path", id: nextId, fromRail: true } : null,
            );
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function RowBtn({
  label,
  srLabel,
  icon,
  onClick,
  pending,
}: {
  label: string;
  srLabel?: string;
  icon: React.ReactNode;
  onClick: () => void;
  pending: boolean;
}) {
  return (
    <button
      type="button"
      disabled={pending}
      onClick={onClick}
      aria-label={srLabel}
      className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-3 text-xs text-[color:var(--color-ink)] hover:border-[color:var(--color-ink)] disabled:opacity-50"
    >
      {icon}
      {label}
    </button>
  );
}

function toForm(p?: AdminPathDto): PathFormState {
  return {
    title: p?.title ?? "",
    provider: p?.provider ?? "",
    providerKind: p?.providerKind ?? "open",
    cost: (p?.cost as PathFormState["cost"]) ?? "free",
    costNote: p?.costNote ?? "",
    outcome: p?.outcome ?? "",
    durationWeeks: String(p?.durationWeeks ?? 4),
    skills: p?.unlocksSkills ?? [],
    national: p?.national ?? false,
    url: p?.url ?? "",
    sebenzaReviewed: p?.sebenzaReviewed ?? false,
  };
}

function toInput(form: PathFormState): PathInput {
  return {
    title: form.title,
    provider: form.provider,
    providerKind: form.providerKind,
    cost: form.cost,
    costNote: form.costNote,
    outcome: form.outcome,
    durationWeeks: Number(form.durationWeeks) || 0,
    unlocksSkills: form.skills.map((s) => s.trim()).filter(Boolean),
    national: form.national,
    url: form.url.trim(),
    sebenzaReviewed: form.sebenzaReviewed,
  };
}

/**
 * The review workspace for one path (or a new one when `path` is absent).
 * Left: every field, editable. Right: what to check before verifying.
 */
function PathDialog({
  path,
  skills,
  queue,
  onGo,
  onClose,
  onDone,
}: {
  path?: AdminPathDto;
  skills: SkillOption[];
  /** Stale path ids, when opened from the re-verification rail. */
  queue?: string[];
  onGo?: (id: string) => void;
  onClose: () => void;
  onDone: (message: string, nextId?: string) => void;
}) {
  const [form, setForm] = useState<PathFormState>(() => toForm(path));
  const [busy, setBusy] = useState<null | "save" | "verify" | "remove">(null);
  const [error, setError] = useState<string | null>(null);

  const index = queue && path ? queue.indexOf(path.id) : -1;
  const inQueue = index >= 0 && queue!.length > 1;
  const nextInQueue = inQueue
    ? (queue![index + 1] ?? queue!.find((id) => id !== path!.id))
    : undefined;
  const link = safeHttpUrl(form.url);
  const { unlinked } = splitSkillNames(form.skills, skills);
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(path));

  async function save(verify: boolean) {
    setError(null);
    setBusy(verify ? "verify" : "save");
    const res = path
      ? await updateLearningPath(path.id, toInput(form), { verify })
      : await createLearningPath(toInput(form));
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (!path) {
      onDone(
        `Added "${form.title}". It is live for seekers who need its skills, and listed under All paths.`,
      );
    } else if (verify) {
      onDone(
        nextInQueue
          ? `Verified "${form.title}". Here is the next one.`
          : `Verified "${form.title}". It is next due for a check in 90 days.`,
        nextInQueue,
      );
    } else {
      onDone(`Saved "${form.title}".`);
    }
  }

  async function remove() {
    if (!path) return;
    setError(null);
    setBusy("remove");
    const res = await softDeleteLearningPath(path.id);
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onDone(
      `Removed "${path.title}". Seekers no longer see it. Restore it from All paths any time.`,
      nextInQueue,
    );
  }

  return (
    <BrandDialog
      open
      onClose={onClose}
      pending={busy !== null}
      maxWidth="wide"
      eyebrow={
        !path
          ? "Learning paths · New"
          : inQueue
            ? `Re-verification · ${index + 1} of ${queue!.length}`
            : path.stale
              ? "Learning path · Needs re-verification"
              : "Learning path"
      }
      title={path ? path.title : "Add a learning path"}
      footer={
        <>
          {path && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={remove}
              className="mr-auto inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-pill)] px-3 text-sm text-[color:var(--color-danger)] hover:bg-[color:var(--color-surface-sunk)] disabled:opacity-50"
            >
              {busy === "remove" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="size-4" aria-hidden="true" />
              )}
              Remove from catalogue
            </button>
          )}
          {path ? (
            <>
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={busy !== null || !dirty}
                onClick={() => save(false)}
              >
                {busy === "save" && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                Save changes
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={busy !== null}
                onClick={() => save(true)}
              >
                {busy === "verify" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                )}
                {dirty ? "Save and mark verified" : "Mark verified"}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={busy !== null}
              onClick={() => save(false)}
            >
              {busy === "save" && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              Add to catalogue
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(260px,1fr)]">
        <div>
          <LearningPathFields
            idPrefix={path ? `path-${path.id}` : "path-new"}
            form={form}
            onChange={setForm}
            skills={skills}
            urlHint="where a seeker enrols"
            showReviewed
          />
          {error && (
            <p
              role="alert"
              className="mt-4 rounded-[var(--radius-sm)] border border-[color:var(--color-danger)] px-3 py-2 text-sm text-[color:var(--color-danger)]"
            >
              {error}
            </p>
          )}
        </div>

        <aside className="space-y-5 max-lg:order-first max-lg:border-b max-lg:border-[color:var(--color-hairline)] max-lg:pb-5 lg:border-l lg:border-[color:var(--color-hairline)] lg:pl-8">
          {inQueue && onGo && (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={busy !== null || index === 0}
                onClick={() => onGo(queue![index - 1]!)}
                className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-3 text-xs disabled:opacity-40"
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
                Previous
              </button>
              <span className="text-xs tabular text-[color:var(--color-ink-soft)]">
                {index + 1} of {queue!.length} to check
              </span>
              <button
                type="button"
                disabled={busy !== null || index === queue!.length - 1}
                onClick={() => onGo(queue![index + 1]!)}
                className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-3 text-xs disabled:opacity-40"
              >
                Skip
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div>
            <h3 className="text-[0.7rem] uppercase tracking-[0.2em] text-[color:var(--color-ink)]">
              Check the course itself
            </h3>
            {link ? (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] px-4 text-sm font-medium hover:bg-[color:var(--color-surface-sunk)]"
              >
                <ExternalLink className="size-4" aria-hidden="true" />
                Open the course page
              </a>
            ) : (
              <p className="mt-2 flex items-start gap-2 rounded-[var(--radius-sm)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] px-3 py-2 text-xs text-[color:var(--color-ink)]">
                <Link2Off className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                No course link yet. Find the provider&rsquo;s own page for this
                course and paste it in, so a seeker has somewhere real to go.
              </p>
            )}
            <ul className="mt-3 space-y-1.5 text-sm text-[color:var(--color-ink-soft)]">
              <li>The course still runs and takes new learners.</li>
              <li>The cost and the duration are still right.</li>
              <li>The link lands on this course, not a general home page.</li>
            </ul>
          </div>

          {path && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-[color:var(--color-hairline)] pt-4 text-sm">
              <dt className="text-[color:var(--color-ink-soft)]">
                Last verified
              </dt>
              <dd>
                {path.lastVerifiedAt
                  ? formatDate(path.lastVerifiedAt)
                  : "Never"}
                {path.stale && (
                  <span className="text-[color:var(--color-accent)]">
                    {" "}
                    (overdue)
                  </span>
                )}
              </dd>
              <dt className="text-[color:var(--color-ink-soft)]">
                Seeker reviews
              </dt>
              <dd>
                {path.reviewCount > 0
                  ? `${path.recommendCount} of ${path.reviewCount} recommend it`
                  : "None yet"}
              </dd>
              <dt className="text-[color:var(--color-ink-soft)]">Skills</dt>
              <dd>
                {unlinked.length > 0
                  ? `${unlinked.length} name${unlinked.length === 1 ? "" : "s"} not in the skills list`
                  : form.skills.length > 0
                    ? "All linked to the skills list"
                    : "None chosen, so no seeker is shown this course"}
              </dd>
            </dl>
          )}

          {path && (
            <p className="text-xs text-[color:var(--color-ink-soft)]">
              Marking verified records today as the last check and takes this
              path off the re-verification list for 90 days.
            </p>
          )}
        </aside>
      </div>
    </BrandDialog>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-ZA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
