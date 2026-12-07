/**
 * Utilitaires de gestion des dates hôtelières fixes (Fuseau officiel de Madagascar : UTC+3).
 * Garantit que les dates de séjours et de planning sont STRICTEMENT IDENTIQUES sur tous les postes,
 * comptes et navigateurs, indépendamment de l'heure locale ou du fuseau horaire de l'appareil.
 */

/**
 * Convertit n'importe quelle date (ISO UTC, Date JS, ou YYYY-MM-DD) en format civil 'YYYY-MM-DD'
 * calé avec exactitude sur le fuseau horaire de Madagascar (UTC+3 / Indian/Antananarivo).
 */
export function toHotelYMD(val: string | Date | undefined | null): string {
  if (!val) return "";
  if (typeof val === "string" && val.length === 10 && val[4] === "-" && val[7] === "-") {
    return val;
  }
  const d = typeof val === "string" ? new Date(val) : val;
  if (isNaN(d.getTime())) return "";

  // Calage sur UTC+3 (fuseau officiel de Madagascar)
  const mada = new Date(d.getTime() + 3 * 3600000);
  const y = mada.getUTCFullYear();
  const m = String(mada.getUTCMonth() + 1).padStart(2, "0");
  const day = String(mada.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Ajoute ou soustrait N jours à une date 'YYYY-MM-DD' de façon arithmétique pure (aucun effet de fuseau).
 */
export function addDaysToYMD(ymd: string, n: number): string {
  if (!ymd) return "";
  const parts = ymd.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return ymd;
  const [y, m, d] = parts;
  const date = new Date(Date.UTC(y, m - 1, d + n));
  const ry = date.getUTCFullYear();
  const rm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const rd = String(date.getUTCDate()).padStart(2, "0");
  return `${ry}-${rm}-${rd}`;
}

/**
 * Calcule le nombre de nuits entre deux dates 'YYYY-MM-DD'.
 */
export function diffNightsYMD(startYMD: string, endYMD: string): number {
  if (!startYMD || !endYMD) return 1;
  const pStart = startYMD.split("-").map(Number);
  const pEnd = endYMD.split("-").map(Number);
  const dStart = Date.UTC(pStart[0], pStart[1] - 1, pStart[2]);
  const dEnd = Date.UTC(pEnd[0], pEnd[1] - 1, pEnd[2]);
  return Math.max(1, Math.round((dEnd - dStart) / 86400000));
}

/**
 * Formate une date en format français 'dd/MM/yyyy' à partir de n'importe quel format,
 * garanti sans décalage de fuseau horaire.
 */
export function formatHotelDate(val: string | Date | undefined | null): string {
  const ymd = toHotelYMD(val);
  if (!ymd) return "-";
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Formate une date en format court 'dd/MM' (ex: '19/10').
 */
export function formatHotelDateShort(val: string | Date | undefined | null): string {
  const ymd = toHotelYMD(val);
  if (!ymd) return "-";
  const [, m, d] = ymd.split("-");
  return `${d}/${m}`;
}

/**
 * Convertit un 'YYYY-MM-DD' ou Date en ISO de stockage standard (Minuit Madagascar = 21h UTC la veille).
 * Assure la cohérence stricte avec toutes les données historiques déjà présentes en base de données.
 */
export function toHotelStorageISO(ymdOrDate: string | Date): string {
  const ymd = toHotelYMD(ymdOrDate);
  if (!ymd) return "";
  const [y, m, d] = ymd.split("-").map(Number);
  // Minuit à Madagascar (UTC+3) = 21h00 UTC la veille
  const utcDate = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 3 * 3600000);
  return utcDate.toISOString();
}

/**
 * Crée un objet Date local centré à midi (12:00) pour une date 'YYYY-MM-DD'.
 * Évite tout risque de franchissement de minuit lors des manipulations locales date-fns.
 */
export function parseHotelYMDToNoon(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}
