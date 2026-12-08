"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BrandDialog } from "@/components/ui/BrandDialog";
import { sendTownProfileUpdate } from "@/lib/admin/outreach-actions";

/**
 * 2026-12-09: sends the one profile follow-up to a town, worded as news
 * ("employers in <town> are being invited"). The administrator has to
 * confirm the statement is true, sees exactly what will be sent, and is
 * told afterwards how many went out.
 */
export function TownUpdateButton({
  citySlug,
  town,
  reach,
}: {
  citySlug: string;
  town: string;
  reach: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);

  if (sent !== null) {
    return (
      <p role="status" className="text-sm text-[color:var(--color-employed)]">
        Sent to {sent} {sent === 1 ? "person" : "people"} in {town}. Each of them now has their one
        follow-up; the list below shows the date.
      </p>
    );
  }

  if (reach === 0) {
    return (
      <p className="text-sm text-[color:var(--color-ink-soft)]">
        Nobody in {town} can be sent an update right now. Everyone has either finished the basics,
        already had their one follow-up, or has not confirmed their email.
      </p>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setConfirmed(false);
          setOpen(true);
        }}
        className="inline-flex min-h-11 items-center rounded-[var(--radius-pill)] bg-[color:var(--color-ink)] px-5 text-sm font-medium text-[color:var(--color-paper)]"
      >
        Tell {reach} {reach === 1 ? "person" : "people"} employers are coming
      </button>

      <BrandDialog
        open={open}
        onClose={() => (pending ? undefined : setOpen(false))}
        eyebrow={`Town update · ${town}`}
        title={`Send to ${reach} ${reach === 1 ? "person" : "people"}?`}
        pending={pending}
        maxWidth="lg"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={pending}
              className="min-h-11 px-3 text-sm text-[color:var(--color-ink-soft)] hover:text-[color:var(--color-ink)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={pending || !confirmed}
              onClick={() => {
                setError(null);
                startTransition(async () => {
                  const res = await sendTownProfileUpdate({ citySlug, confirmed });
                  if (!res.ok) {
                    setError(res.message);
                    return;
                  }
                  setSent(res.sent);
                  setOpen(false);
                  router.refresh();
                });
              }}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-pill)] bg-[color:var(--color-ink)] px-5 text-sm font-medium text-[color:var(--color-paper)] disabled:opacity-50"
            >
              {pending ? "Sending…" : "Send the update"}
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-sm leading-relaxed text-[color:var(--color-ink)]">
          <p>
            Each person gets one message, in the bell and by email, naming what their own profile
            is still missing. It opens like this:
          </p>
          <blockquote className="border-l-4 border-[color:var(--color-brand)] bg-[color:var(--color-surface-sunk)] p-4">
            <p className="font-display text-lg leading-snug">
              Employers in {town} are being invited to Sebenza
            </p>
            <p className="mt-2 text-[color:var(--color-ink-soft)]">
              We are introducing Sebenza to businesses in {town}. When they search, they open
              profiles with a photo, a short summary and at least three skills first. Yours is
              still missing…
            </p>
          </blockquote>
          <ul className="list-disc space-y-1 pl-5 text-[color:var(--color-ink-soft)]">
            <li>It can be sent to each person once, ever. There is no second town update.</li>
            <li>
              Some of these people were told earlier that the first reminder was the only one.
              This is news about their town, and sending it is your decision.
            </li>
            <li>People who switched this kind of message off will not get the email.</li>
          </ul>
          <label className="flex items-start gap-3 rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] p-3">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-1 size-5 shrink-0 accent-[color:var(--color-brand)]"
            />
            <span>
              It is true: I am approaching businesses in {town} now or in the next few weeks.
            </span>
          </label>
          {error && (
            <p role="alert" className="text-[color:var(--color-danger)]">
              {error}
            </p>
          )}
        </div>
      </BrandDialog>
    </>
  );
}
