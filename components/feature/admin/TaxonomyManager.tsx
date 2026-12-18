"use client";

import { useMemo, useState, useTransition } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
  addSkill,
  removeSkill,
  updateSkill,
  addProfession,
  removeProfession,
  updateProfession,
  addCity,
  removeCity,
  updateCity,
} from "@/lib/admin/taxonomy";

export type TaxonomyKind = "skills" | "professions" | "cities" | "provinces";

export interface TaxonomyRow {
  slug: string;
  label: string;
  /** Cities only. */
  provinceSlug?: string;
  provinceLabel?: string;
  /** Skills + professions: "also known as" names (0082). */
  aliases?: string[];
  /** Provinces aren't editable from this surface (seeded by Stats SA). */
  readOnly?: boolean;
  /** Skills only  technical | professional (2026-08-24). */
  category?: string;
}

interface Props {
  kind: TaxonomyKind;
  rows: TaxonomyRow[];
  /** For cities only  list of provinces to pick from. */
  provinces?: Array<{ slug: string; label: string }>;
}

export function TaxonomyManager({ kind, rows, provinces }: Props) {
  const [pending, startTransition] = useTransition();
  const [showAdd, setShowAdd] = useState(false);
  // Non-null while the panel edits an existing row (its immutable slug).
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [slug, setSlug] = useState("");
  const [label, setLabel] = useState("");
  const [provinceSlug, setProvinceSlug] = useState(provinces?.[0]?.slug ?? "");
  const [category, setCategory] = useState<"technical" | "professional">("technical");
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // 0082: "also known as" names, comma separated, skills + professions.
  const [aliases, setAliases] = useState("");
  const hasAliases = kind === "skills" || kind === "professions";

  const readOnlyKind = kind === "provinces";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.slug.includes(q) ||
        (r.aliases ?? []).some((a) => a.toLowerCase().includes(q)) ||
        (r.provinceLabel ?? "").toLowerCase().includes(q),
    );
  }, [rows, query]);

  function openAdd() {
    setEditingSlug(null);
    setSlug("");
    setLabel("");
    setProvinceSlug(provinces?.[0]?.slug ?? "");
    setCategory("technical");
    setAliases("");
    setShowAdd(true);
    setError(null);
  }

  function openEdit(row: TaxonomyRow) {
    setEditingSlug(row.slug);
    setSlug(row.slug);
    setLabel(row.label);
    setProvinceSlug(row.provinceSlug ?? provinces?.[0]?.slug ?? "");
    setCategory(row.category === "professional" ? "professional" : "technical");
    setAliases((row.aliases ?? []).join(", "));
    setShowAdd(true);
    setError(null);
  }

  function submitAdd() {
    setError(null);
    startTransition(async () => {
      const res = editingSlug
        ? kind === "skills"
          ? await updateSkill({ slug: editingSlug, label, category, aliases })
          : kind === "professions"
            ? await updateProfession({ slug: editingSlug, label, aliases })
            : await updateCity({ slug: editingSlug, label, provinceSlug })
        : kind === "skills"
          ? await addSkill({ slug, label, category, aliases })
          : kind === "professions"
            ? await addProfession({ slug, label, aliases })
            : await addCity({ slug, label, provinceSlug });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setShowAdd(false);
      setEditingSlug(null);
      setSlug("");
      setLabel("");
    });
  }

  function submitRemove(rowSlug: string) {
    if (!window.confirm(`Remove "${rowSlug}" from ${kind}? This cannot be undone.`))
      return;
    setError(null);
    startTransition(async () => {
      const res =
        kind === "skills"
          ? await removeSkill({ slug: rowSlug })
          : kind === "professions"
            ? await removeProfession({ slug: rowSlug })
            : await removeCity({ slug: rowSlug });
      if (!res.ok) setError(res.message);
    });
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[color:var(--color-ink-soft)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${kind}…`}
              aria-label={`Search ${kind}`}
              className="h-10 w-64 max-w-full rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] pl-9 pr-4 text-sm"
            />
          </label>
          <span className="text-xs text-[color:var(--color-ink-soft)]">
            {query
              ? `${filtered.length} of ${rows.length} ${kind}`
              : `${rows.length} ${kind}`}
          </span>
        </div>
        {!readOnlyKind && !showAdd && (
          <Button type="button" variant="primary" size="sm" onClick={openAdd}>
            <Plus className="size-4" aria-hidden="true" /> Add {kind === "cities" ? "city" : kind.slice(0, -1)}
          </Button>
        )}
      </div>

      {showAdd && !readOnlyKind && (
        <form
          className="mb-4 grid gap-3 rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-4 md:grid-cols-[1fr_1fr_auto_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            submitAdd();
          }}
        >
          <input
            required
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label (display name)"
            className="h-10 rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 text-sm"
          />
          <input
            required
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
            placeholder="slug-kebab-case"
            readOnly={editingSlug !== null}
            title={
              editingSlug !== null
                ? "Slugs are referenced by profiles and vacancies, so they cannot change."
                : undefined
            }
            className={
              "h-10 rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] px-3 font-mono text-xs " +
              (editingSlug !== null
                ? "bg-[color:var(--color-surface-sunk,#efece3)] text-[color:var(--color-ink-soft)]"
                : "bg-[color:var(--color-paper)]")
            }
          />
          {hasAliases && (
            <label className="md:order-last md:col-span-4">
              <span className="block text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
                Also known as (optional, comma separated)
              </span>
              <input
                value={aliases}
                onChange={(e) => setAliases(e.target.value)}
                maxLength={400}
                placeholder={
                  kind === "skills"
                    ? "e.g. Fast-moving consumer goods, FMCG sales"
                    : "e.g. HR Officer, Human Resources"
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 text-sm"
              />
              <span className="mt-1 block text-xs text-[color:var(--color-ink-soft)]">
                Anyone who types one of these lands on this entry. Capitals,
                spaces and symbols are ignored, so only list different words.
              </span>
            </label>
          )}
          {kind === "cities" && provinces ? (
            <CustomSelect
              key={editingSlug ?? "new"}
              ariaLabel="Province"
              variant="compact"
              name="province"
              defaultValue={provinceSlug}
              onChange={(v) => setProvinceSlug(v)}
              options={provinces.map((p) => ({ value: p.slug, label: p.label }))}
            />
          ) : kind === "skills" ? (
            // 2026-08-24  technical | professional groups the seeker
            // editor + profile; recategorise any skill here.
            <CustomSelect
              key={`cat-${editingSlug ?? "new"}`}
              ariaLabel="Category"
              variant="compact"
              name="category"
              value={category}
              onChange={(v) =>
                setCategory(v === "professional" ? "professional" : "technical")
              }
              options={[
                { value: "technical", label: "Technical skill" },
                { value: "professional", label: "Professional skill" },
              ]}
            />
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <Button type="submit" variant="primary" size="sm" disabled={pending}>
              {pending ? "Saving…" : editingSlug ? "Save" : "Add"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setShowAdd(false);
                setEditingSlug(null);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
          {error && (
            <p className="md:col-span-4 text-xs text-[color:var(--color-danger)]">
              {error}
            </p>
          )}
        </form>
      )}

      {error && !showAdd && (
        <p className="mb-3 rounded-[var(--radius-sm)] border border-[color:var(--color-danger)] bg-[color:var(--color-danger-tint,#FEECEB)] px-3 py-2 text-xs text-[color:var(--color-danger)]">
          {error}
        </p>
      )}

      {filtered.length === 0 ? (
        <p className="rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6 text-sm text-[color:var(--color-ink-soft)]">
          No {kind} match &ldquo;{query}&rdquo;.
        </p>
      ) : (
        <>
      <div className="hidden overflow-hidden rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-2 border-[color:var(--color-ink)] text-left text-[0.7rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
              <th className="px-5 py-3 font-normal">Label</th>
              <th className="px-5 py-3 font-normal">Slug</th>
              {kind === "skills" && (
                <th className="px-5 py-3 font-normal">Category</th>
              )}
              {kind === "cities" && (
                <th className="px-5 py-3 font-normal">Province</th>
              )}
              <th className="px-5 py-3 font-normal w-px" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr
                key={row.slug}
                className="border-t border-[color:var(--color-hairline)]"
              >
                <td className="px-5 py-2.5 font-display text-base">{row.label}</td>
                {kind === "skills" && (
                  <td className="px-5 py-2.5">
                    <span
                      className={`inline-flex rounded-[var(--radius-pill)] border px-2 py-0.5 text-[0.62rem] uppercase tracking-[0.14em] ${
                        row.category === "professional"
                          ? "border-[color:var(--color-accent)]/50 text-[color:var(--color-accent)]"
                          : "border-[color:var(--color-brand)]/50 text-[color:var(--color-brand-strong)]"
                      }`}
                    >
                      {row.category === "professional" ? "Professional" : "Technical"}
                    </span>
                  </td>
                )}
                <td className="px-5 py-2.5 font-mono text-xs text-[color:var(--color-ink-soft)]">
                  {row.slug}
                </td>
                {kind === "cities" && (
                  <td className="px-5 py-2.5 text-[color:var(--color-ink-soft)]">
                    {row.provinceLabel ?? ""}
                  </td>
                )}
                <td className="px-5 py-2.5 text-right">
                  {!readOnlyKind && (
                    <span className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Edit ${row.label}`}
                        disabled={pending}
                        onClick={() => openEdit(row)}
                        className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] p-1.5 text-[color:var(--color-ink-soft)] hover:border-[color:var(--color-ink)] hover:text-[color:var(--color-ink)] disabled:opacity-60"
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${row.label}`}
                        disabled={pending}
                        onClick={() => submitRemove(row.slug)}
                        className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] p-1.5 text-[color:var(--color-ink-soft)] hover:border-[color:var(--color-danger)] hover:text-[color:var(--color-danger)] disabled:opacity-60"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-2 md:hidden">
        {filtered.map((row) => (
          <li
            key={row.slug}
            className="flex items-center justify-between gap-3 rounded-xl border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-3"
          >
            <div className="min-w-0">
              <div className="font-display text-base leading-tight">{row.label}</div>
              <div className="truncate text-xs">
                <code className="font-mono text-[color:var(--color-ink-soft)]">
                  {row.slug}
                </code>
                {row.provinceLabel && (
                  <span className="ml-2 text-[color:var(--color-ink-soft)]">
                    · {row.provinceLabel}
                  </span>
                )}
              </div>
            </div>
            {!readOnlyKind && (
              <span className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  aria-label={`Edit ${row.label}`}
                  disabled={pending}
                  onClick={() => openEdit(row)}
                  className="inline-flex size-11 items-center justify-center rounded-full border border-[color:var(--color-hairline)] text-[color:var(--color-ink-soft)] hover:border-[color:var(--color-ink)] hover:text-[color:var(--color-ink)] disabled:opacity-60"
                >
                  <Pencil className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${row.label}`}
                  disabled={pending}
                  onClick={() => submitRemove(row.slug)}
                  className="inline-flex size-11 items-center justify-center rounded-full border border-[color:var(--color-hairline)] text-[color:var(--color-ink-soft)] hover:border-[color:var(--color-danger)] hover:text-[color:var(--color-danger)] disabled:opacity-60"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
        </>
      )}
    </div>
  );
}
