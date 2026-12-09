import { PointagePresence } from "../api";

/**
 * Construit la clé composite immuable d'un brouillon de pointage (E18) :
 * isole strictement les saisies non sauvegardées par couple (dateYMD, employeId).
 */
export function makePointageDraftKey(dateYMD: string, employeId: string): string {
  return `${dateYMD}::${employeId}`;
}

export function getPointageDraft(
  drafts: Record<string, Partial<PointagePresence>>,
  dateYMD: string,
  employeId: string
): Partial<PointagePresence> {
  return drafts[makePointageDraftKey(dateYMD, employeId)] || {};
}

export function setPointageDraftField(
  drafts: Record<string, Partial<PointagePresence>>,
  dateYMD: string,
  employeId: string,
  field: keyof PointagePresence,
  value: unknown
): Record<string, Partial<PointagePresence>> {
  const key = makePointageDraftKey(dateYMD, employeId);
  return {
    ...drafts,
    [key]: {
      ...drafts[key],
      [field]: value,
    },
  };
}

export function clearPointageDraftForDate(
  drafts: Record<string, Partial<PointagePresence>>,
  dateYMD: string,
  employeId: string
): Record<string, Partial<PointagePresence>> {
  const key = makePointageDraftKey(dateYMD, employeId);
  if (!(key in drafts)) return drafts;
  const next = { ...drafts };
  delete next[key];
  return next;
}

export function countUnsavedPointageDraftsForDate(
  drafts: Record<string, Partial<PointagePresence>>,
  dateYMD: string
): number {
  const prefix = `${dateYMD}::`;
  return Object.keys(drafts).filter((key) => key.startsWith(prefix)).length;
}

/**
 * Retourne la liste dédupliquée et triée des mois (`YYYY-MM`) couverts par un intervalle [startDateStr, endDateStr] (§10.6).
 */
export function getPointageMonthsForRange(
  startDateStr: string,
  endDateStr: string
): string[] {
  const startMonth = startDateStr.slice(0, 7);
  const endMonth = endDateStr.slice(0, 7);
  const months = [startMonth, endMonth].filter((m) => /^\d{4}-\d{2}$/.test(m));
  return Array.from(new Set(months)).sort();
}
