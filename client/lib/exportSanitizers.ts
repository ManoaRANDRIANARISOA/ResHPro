/**
 * Utilitaires de sanitisation pour les exports CSV et les impressions HTML (E01, M12).
 */

/**
 * Échappe les caractères HTML critiques afin d'empêcher toute injection DOM/script
 * lors de l'écriture de templates HTML d'impression.
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Valide et assainit une URL d'image pour un attribut HTML `src="..."`.
 * N'autorise que :
 * - https://... ou http://...
 * - chemin relatif local /... (hors protocol-relative //...)
 * - data:image/(png|jpeg|jpg|webp|gif);base64,...
 * Rejette explicitement javascript:, vbscript:, data:text/html, data:image/svg+xml
 * et toute chaîne contenant des caractères dangereux pour un attribut HTML.
 */
export function sanitizeImageUrl(url?: string | null): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";

  // Refuser tout caractère permettant de casser l'attribut src="" ou d'injecter du contrôle
  if (/["'<>\r\n\t\s]/.test(trimmed)) return "";

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  return "";
}

/**
 * Formate une cellule CSV de manière sûre (M12) :
 * - Conserve intacts les nombres finis (y compris négatifs légitimes).
 * - Neutralise les formules tableur (=, +, -, @, \t, \r y compris après espaces initiaux)
 *   en préfixant par une apostrophe `'`.
 * - Encadre de guillemets doubles et échappe `"` si la valeur contient `"`, `,`, `;`, `\r` ou `\n`.
 */
export function formatCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";

  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }

  let str = String(value);
  const withoutLeadingSpaces = str.replace(/^ +/, "");
  if (/^[=+\-@\t\r]/.test(str) || /^[=+\-@\t\r]/.test(withoutLeadingSpaces)) {
    str = `'${str}`;
  }

  if (
    str.includes('"') ||
    str.includes(",") ||
    str.includes(";") ||
    str.includes("\r") ||
    str.includes("\n")
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}
