/**
 * Every town in the built-in list as one searchable set, for fields that
 * ask "which town?" without asking the province first (the town a person
 * works in). The value is the LABEL, which is the on-disk form
 * (lib/geo/canonical.ts). Pure and DB-free.
 */
import { PROVINCES } from "@/lib/mock/taxonomy";

export interface CityOption {
  value: string;
  label: string;
  /** Province, shown under the town so two towns of one name can be told apart. */
  description: string;
}

export const CITY_OPTIONS: readonly CityOption[] = PROVINCES.flatMap((p) =>
  p.cities.map((c) => ({ value: c.label, label: c.label, description: p.label })),
).sort((a, b) => a.label.localeCompare(b.label, "en"));
