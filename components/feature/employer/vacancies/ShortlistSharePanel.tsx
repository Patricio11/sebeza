"use client";

/**
 * Shortlist links on the vacancy page (2026-12-13, flag
 * `feature_flag_shortlist_share`).
 *
 * The recruiter picks from the people who ACCEPTED this vacancy, adds an
 * optional line about each and a message, and gets a private link for
 * the client or hiring manager. Below the button sits every link already
 * made, with who is on it, what the reader answered, and a switch-off.
 *
 * Viewers see the list; only Owners and Recruiters can make or switch
 * off a link (the server refuses regardless).
 */

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import {
  Check,
  Copy,
  Link2,
  Lock,
  MessageCircle,
  Share2,
  ThumbsUp,
  Clock,
} from "lucide-react";
import { BrandDialog } from "@/components/ui/BrandDialog";
import { Button } from "@/components/ui/Button";
import { TextField, TextareaField } from "@/components/ui/FormField";
import { formatDateZA } from "@/lib/utils";
import type { ShortlistShareRow } from "@/lib/employer/shortlist-share";

/** Mirrors lib/vacancy/shares.ts (a server-only module). */
const EXPIRY_DAYS = [7, 14, 30] as const;
const MAX_CANDIDATES = 12;

export interface ShareableCandidate {
  invitationId: string;
  displayName: string;
  /** Has an interview booked: ticked by default. */
  hasInterview: boolean;
}

interface CreateInput {
  candidates: { invitationId: string; note?: string }[];
  recipientLabel?: string;
  note?: string;
  expiryDays: number;
}

interface Props {
  vacancyTitle: string;
  vacancyOpen: boolean;
  canEdit: boolean;
  /** Absolute site URL, resolved on the server. */
  siteUrl: string;
  candidates: ShareableCandidate[];
  shares: ShortlistShareRow[];
  createAction: (
    input: CreateInput,
  ) => Promise<{ ok: true; token: string } | { ok: false; message: string }>;
  revokeAction: (
    shareId: string,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
}

export function ShortlistSharePanel({
  vacancyTitle,
  vacancyOpen,
  canEdit,
  siteUrl,
  candidates,
  shares,
  createAction,
  revokeAction,
}: Props) {
  const t = useTranslations("employerVacancies.shortlistShare");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);

  const defaultPicked = useMemo(
    () =>
      new Set(
        candidates
          .filter((c) => c.hasInterview)
          .slice(0, MAX_CANDIDATES)
          .map((c) => c.invitationId),
      ),
    [candidates],
  );
  const [picked, setPicked] = useState<Set<string>>(defaultPicked);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [recipient, setRecipient] = useState("");
  const [message, setMessage] = useState("");
  const [expiryDays, setExpiryDays] = useState<number>(14);

  const urlFor = (token: string) => `${siteUrl}/shortlist/${token}`;

  function openDialog() {
    setPicked(defaultPicked);
    setNotes({});
    setRecipient("");
    setMessage("");
    setExpiryDays(14);
    setError(null);
    setCreatedUrl(null);
    setOpen(true);
  }

  function closeDialog() {
    if (pending) return;
    setOpen(false);
    // The list below reads from the server; show the new link there.
    if (createdUrl) router.refresh();
  }

  function togglePick(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_CANDIDATES) next.add(id);
      return next;
    });
  }

  function submit() {
    setError(null);
    if (picked.size === 0) {
      setError(t("dialog.pickOne"));
      return;
    }
    // Keep the order the pipeline shows.
    const chosen = candidates.filter((c) => picked.has(c.invitationId));
    startTransition(async () => {
      const res = await createAction({
        candidates: chosen.map((c) => ({
          invitationId: c.invitationId,
          note: notes[c.invitationId]?.trim() || undefined,
        })),
        recipientLabel: recipient.trim() || undefined,
        note: message.trim() || undefined,
        expiryDays,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setCreatedUrl(urlFor(res.token));
    });
  }

  const canShare = canEdit && vacancyOpen && candidates.length > 0;
  const blockedReason = !vacancyOpen
    ? t("needOpen")
    : candidates.length === 0
      ? t("needAccepted")
      : null;

  return (
    <section
      aria-labelledby="shortlist-share-h"
      className="mb-6 rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5 md:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <h2
            id="shortlist-share-h"
            className="flex items-center gap-2 text-[0.72rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]"
          >
            <Share2 className="size-3.5" aria-hidden="true" />
            {t("heading")}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
            {t("sub")}
          </p>
        </div>
        {canEdit && (
          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={!canShare}
            onClick={openDialog}
          >
            {t("cta")}
          </Button>
        )}
      </div>
      {canEdit && blockedReason && (
        <p className="mt-3 text-xs italic text-[color:var(--color-ink-soft)]">
          {blockedReason}
        </p>
      )}

      {shares.length > 0 && (
        <ul className="mt-5 flex flex-col gap-4 border-t border-[color:var(--color-hairline)] pt-5">
          {shares.map((share) => (
            <ShareRow
              key={share.id}
              share={share}
              url={urlFor(share.token)}
              vacancyTitle={vacancyTitle}
              vacancyOpen={vacancyOpen}
              canEdit={canEdit}
              revokeAction={revokeAction}
            />
          ))}
        </ul>
      )}

      <BrandDialog
        open={open}
        onClose={closeDialog}
        eyebrow={t("dialog.eyebrow")}
        title={createdUrl ? t("dialog.doneTitle") : t("dialog.title")}
        pending={pending}
        maxWidth="xl"
        footer={
          createdUrl ? (
            <Button type="button" variant="primary" size="md" onClick={closeDialog}>
              {t("dialog.done")}
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={pending}
                onClick={closeDialog}
              >
                {t("dialog.cancel")}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={pending || picked.size === 0}
                onClick={submit}
              >
                {pending
                  ? t("dialog.creating")
                  : t("dialog.create", { count: picked.size })}
              </Button>
            </>
          )
        }
      >
        {createdUrl ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm leading-relaxed text-[color:var(--color-ink)]">
              {t("dialog.doneBody")}
            </p>
            <LinkActions url={createdUrl} vacancyTitle={vacancyTitle} />
            <p className="flex items-start gap-2 text-xs leading-relaxed text-[color:var(--color-ink-soft)]">
              <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {t("dialog.doneTold")}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {error && (
              <div
                role="alert"
                className="rounded-[var(--radius-sm)] border border-[color:var(--color-danger)] bg-[color:var(--color-danger)]/10 px-4 py-3 text-sm text-[color:var(--color-danger)]"
              >
                {error}
              </div>
            )}

            <fieldset className="flex flex-col gap-2">
              <legend className="text-[0.72rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]">
                {t("dialog.whoLegend")}
              </legend>
              <p className="text-xs text-[color:var(--color-ink-soft)]">
                {t("dialog.whoSub", { max: MAX_CANDIDATES })}
              </p>
              <ul className="mt-1 flex flex-col gap-2">
                {candidates.map((c) => {
                  const on = picked.has(c.invitationId);
                  return (
                    <li
                      key={c.invitationId}
                      className={
                        "rounded-[var(--radius-sm)] border p-3 " +
                        (on
                          ? "border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)]"
                          : "border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]")
                      }
                    >
                      <label className="flex cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={
                            pending || (!on && picked.size >= MAX_CANDIDATES)
                          }
                          onChange={() => togglePick(c.invitationId)}
                          className="size-4 cursor-pointer accent-[color:var(--color-brand-strong)]"
                        />
                        <span className="flex-1 font-display text-base text-[color:var(--color-ink)]">
                          {c.displayName}
                        </span>
                        {c.hasInterview && (
                          <span className="rounded-[var(--radius-pill)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent)]/10 px-2 py-0.5 text-[0.62rem] uppercase tracking-[0.16em] text-[color:var(--color-accent)]">
                            {t("dialog.interviewChip")}
                          </span>
                        )}
                      </label>
                      {on && (
                        <input
                          type="text"
                          value={notes[c.invitationId] ?? ""}
                          onChange={(e) =>
                            setNotes((prev) => ({
                              ...prev,
                              [c.invitationId]: e.target.value,
                            }))
                          }
                          maxLength={200}
                          disabled={pending}
                          placeholder={t("dialog.personNotePlaceholder")}
                          aria-label={t("dialog.personNoteAria", {
                            name: c.displayName,
                          })}
                          className="mt-2 h-10 w-full rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 text-sm text-[color:var(--color-ink)] outline-none placeholder:text-[color:var(--color-ink-soft)] focus:border-[color:var(--color-ink)]"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </fieldset>

            <TextareaField
              id="shortlist-message"
              label={t("dialog.messageLabel")}
              optional
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={400}
              disabled={pending}
              placeholder={t("dialog.messagePlaceholder")}
            />

            <TextField
              id="shortlist-recipient"
              label={t("dialog.recipientLabel")}
              optional
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              maxLength={80}
              disabled={pending}
              placeholder={t("dialog.recipientPlaceholder")}
              hint={t("dialog.recipientHint")}
            />

            <fieldset className="flex flex-col gap-2">
              <legend className="text-[0.72rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]">
                {t("dialog.expiryLegend")}
              </legend>
              <ul className="flex flex-wrap gap-2">
                {EXPIRY_DAYS.map((days) => (
                  <li key={days}>
                    <button
                      type="button"
                      aria-pressed={expiryDays === days}
                      disabled={pending}
                      onClick={() => setExpiryDays(days)}
                      className={
                        "min-h-9 rounded-[var(--radius-pill)] border px-3 py-1.5 text-xs transition-colors " +
                        (expiryDays === days
                          ? "border-[color:var(--color-ink)] bg-[color:var(--color-ink)] text-[color:var(--color-paper)]"
                          : "border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] text-[color:var(--color-ink)] hover:border-[color:var(--color-ink)]")
                      }
                    >
                      {t("dialog.expiryDays", { days })}
                    </button>
                  </li>
                ))}
              </ul>
            </fieldset>

            <div className="rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface-sunk)] p-4">
              <p className="flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]">
                <Lock className="size-3.5" aria-hidden="true" />
                {t("dialog.rulesHeading")}
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[color:var(--color-ink-soft)]">
                <li>{t("dialog.rule1")}</li>
                <li>{t("dialog.rule2")}</li>
                <li>{t("dialog.rule3")}</li>
              </ul>
            </div>
          </div>
        )}
      </BrandDialog>
    </section>
  );
}

function LinkActions({
  url,
  vacancyTitle,
}: {
  url: string;
  vacancyTitle: string;
}) {
  const t = useTranslations("employerVacancies.shortlistShare");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // No clipboard API: the field below selects itself on focus.
    }
  }

  const waHref = `https://wa.me/?text=${encodeURIComponent(
    t("whatsappText", { title: vacancyTitle, url }),
  )}`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        aria-label={t("linkAria")}
        className="min-w-0 flex-1 basis-56 rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-3 py-2 font-mono text-xs text-[color:var(--color-ink)]"
      />
      <button
        type="button"
        onClick={copy}
        className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] bg-[color:var(--color-ink)] px-4 py-2 text-xs font-medium text-[color:var(--color-surface)] transition-transform hover:-translate-y-0.5"
      >
        {copied ? (
          <>
            <Check className="size-3.5" aria-hidden="true" />
            {t("copied")}
          </>
        ) : (
          <>
            <Copy className="size-3.5" aria-hidden="true" />
            {t("copy")}
          </>
        )}
      </button>
      <a
        href={waHref}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border-2 border-[color:var(--color-ink)] px-4 py-2 text-xs font-medium text-[color:var(--color-ink)] transition-colors hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-surface)]"
      >
        <MessageCircle className="size-3.5" aria-hidden="true" />
        {t("whatsapp")}
      </a>
    </div>
  );
}

function ShareRow({
  share,
  url,
  vacancyTitle,
  vacancyOpen,
  canEdit,
  revokeAction,
}: {
  share: ShortlistShareRow;
  url: string;
  vacancyTitle: string;
  vacancyOpen: boolean;
  canEdit: boolean;
  revokeAction: Props["revokeAction"];
}) {
  const t = useTranslations("employerVacancies.shortlistShare");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status: "live" | "off" | "expired" | "paused" = share.revokedAt
    ? "off"
    : share.expired
      ? "expired"
      : vacancyOpen
        ? "live"
        : "paused";
  const statusClass =
    status === "live"
      ? "border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] text-[color:var(--color-brand-strong)]"
      : "border-[color:var(--color-hairline)] bg-[color:var(--color-surface-sunk)] text-[color:var(--color-ink-soft)]";

  function revoke() {
    setError(null);
    startTransition(async () => {
      const res = await revokeAction(share.id);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setConfirming(false);
      router.refresh();
    });
  }

  return (
    <li className="rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 font-display text-base text-[color:var(--color-ink)]">
          <Link2 className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {share.recipientLabel ?? t("row.untitled")}
          </span>
        </p>
        <span
          className={`rounded-[var(--radius-pill)] border px-2 py-0.5 text-[0.62rem] uppercase tracking-[0.16em] ${statusClass}`}
        >
          {t(`row.status.${status}`)}
        </span>
      </div>
      <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]">
        {t("row.dates", {
          made: formatDateZA(share.createdAt),
          until: formatDateZA(share.expiresAt),
        })}
      </p>

      <ul className="mt-3 flex flex-col gap-1.5">
        {share.candidates.map((c) => (
          <li
            key={c.invitationId}
            className="flex flex-wrap items-center justify-between gap-2 text-sm"
          >
            <span
              className={
                c.stillListed
                  ? "text-[color:var(--color-ink)]"
                  : "text-[color:var(--color-ink-soft)] line-through"
              }
            >
              {c.displayName}
            </span>
            {!c.stillListed ? (
              <span className="text-xs italic text-[color:var(--color-ink-soft)]">
                {t("row.noLongerListed")}
              </span>
            ) : c.response === "interested" ? (
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] px-2 py-0.5 text-[0.65rem] uppercase tracking-[0.14em] text-[color:var(--color-brand-strong)]">
                <ThumbsUp className="size-3" aria-hidden="true" />
                {t("row.interested")}
              </span>
            ) : c.response === "not_now" ? (
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-2 py-0.5 text-[0.65rem] uppercase tracking-[0.14em] text-[color:var(--color-ink-soft)]">
                <Clock className="size-3" aria-hidden="true" />
                {t("row.notNow")}
              </span>
            ) : (
              <span className="text-xs text-[color:var(--color-ink-soft)]">
                {t("row.noAnswer")}
              </span>
            )}
          </li>
        ))}
      </ul>

      {status === "live" && (
        <div className="mt-4">
          <LinkActions url={url} vacancyTitle={vacancyTitle} />
        </div>
      )}
      {status === "paused" && (
        <p className="mt-3 text-xs italic text-[color:var(--color-ink-soft)]">
          {t("row.pausedNote")}
        </p>
      )}

      {canEdit && (status === "live" || status === "paused") && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {confirming ? (
            <>
              <span className="text-xs text-[color:var(--color-ink)]">
                {t("row.confirm")}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pending}
                onClick={revoke}
              >
                {pending ? t("row.switchingOff") : t("row.confirmYes")}
              </Button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirming(false)}
                className="text-[0.7rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)] underline hover:text-[color:var(--color-ink)]"
              >
                {t("row.confirmNo")}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="text-[0.7rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)] underline hover:text-[color:var(--color-ink)]"
            >
              {t("row.switchOff")}
            </button>
          )}
          {error && (
            <span role="alert" className="text-xs text-[color:var(--color-danger)]">
              {error}
            </span>
          )}
        </div>
      )}
    </li>
  );
}
