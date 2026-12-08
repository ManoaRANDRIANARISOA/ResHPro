import { Evenement, EvenementSession } from "../api";
import { isValidYMD } from "../hotelDates";

export interface BuiltEvenementPayload {
  nom: string;
  contact: string;
  date: string;
  heures: string;
  nb: number;
  montantTotal: number;
  statut: Evenement["statut"];
  type: Evenement["type"];
  notes?: string;
  sessions: EvenementSession[];
}

export interface ValidateEvenementResult {
  ok: boolean;
  payload?: BuiltEvenementPayload;
  error?: string;
  errors: string[];
}

/**
 * Construit le payload final d'un événement (dérivation date/heures depuis sessions[0] si présentes)
 * puis valide l'intégralité du payload final avant sauvegarde (M10).
 */
export function buildAndValidateEvenementPayload(
  form: Partial<Evenement>
): ValidateEvenementResult {
  const rawSessions = Array.isArray(form.sessions) ? form.sessions : [];
  const sessions: EvenementSession[] = rawSessions.map((s, idx) => ({
    id: s.id || `sess_${idx + 1}`,
    date: (s.date || "").trim(),
    heures: (s.heures || "").trim(),
    notes: s.notes || "",
  }));

  const finalDate = sessions.length > 0 ? sessions[0].date : (form.date || "").trim();
  const finalHeures = sessions.length > 0 ? sessions[0].heures : (form.heures || "").trim();

  const nom = (form.nom || "").trim();
  const contact = (form.contact || "").trim();
  const nb = Number(form.nb ?? 0);
  const montantTotal = Number(form.montantTotal ?? 0);

  const errors: string[] = [];

  if (!nom) {
    errors.push("Le nom de l'événement est obligatoire.");
  }
  if (!contact) {
    errors.push("Le client / contact est obligatoire.");
  }
  if (!Number.isFinite(nb) || nb <= 0) {
    errors.push("La capacité (nombre de personnes) doit être strictement supérieure à 0.");
  }
  if (!Number.isFinite(montantTotal) || montantTotal < 0) {
    errors.push("Le montant total ne peut pas être négatif.");
  }

  sessions.forEach((s, idx) => {
    if (!isValidYMD(s.date)) {
      errors.push(`La séance #${idx + 1} doit comporter une date valide (YYYY-MM-DD).`);
    }
    if (!s.heures) {
      errors.push(`La séance #${idx + 1} doit préciser des horaires.`);
    }
  });

  if (!isValidYMD(finalDate)) {
    errors.push("La date finale de l'événement est invalide ou manquante (YYYY-MM-DD).");
  }
  if (!finalHeures) {
    errors.push("Les horaires de l'événement sont obligatoires.");
  }

  if (errors.length > 0) {
    return { ok: false, error: errors[0], errors };
  }

  return {
    ok: true,
    errors: [],
    payload: {
      nom,
      contact,
      date: finalDate,
      heures: finalHeures,
      nb,
      montantTotal,
      statut: form.statut || "planifie",
      type: form.type || "autre",
      notes: form.notes ?? "",
      sessions,
    },
  };
}
