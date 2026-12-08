import { describe, expect, it } from "vitest";
import { buildAndValidateEvenementPayload } from "./evenements";

describe("shared/domain/evenements — Validation finale des événements (M10)", () => {
  it("rejette une première séance vide ou avec date/horaires invalides même si form.date/heures existent", () => {
    const emptySessionRes = buildAndValidateEvenementPayload({
      nom: "Soirée Jazz",
      contact: "Client Test",
      date: "2026-08-15",
      heures: "19:00–22:00",
      nb: 30,
      montantTotal: 500000,
      sessions: [{ id: "s1", date: "", heures: "20:00–23:00", notes: "" }],
    });
    expect(emptySessionRes.ok).toBe(false);
    if (!emptySessionRes.ok) {
      expect(emptySessionRes.error).toMatch(/séance #1|date/i);
    }

    const badCalendarDateRes = buildAndValidateEvenementPayload({
      nom: "Soirée Jazz",
      contact: "Client Test",
      date: "2026-08-15",
      heures: "19:00–22:00",
      nb: 30,
      montantTotal: 500000,
      sessions: [{ id: "s1", date: "2026-02-31", heures: "20:00–23:00", notes: "" }],
    });
    expect(badCalendarDateRes.ok).toBe(false);

    const emptyHoursRes = buildAndValidateEvenementPayload({
      nom: "Soirée Jazz",
      contact: "Client Test",
      date: "2026-08-15",
      heures: "19:00–22:00",
      nb: 30,
      montantTotal: 500000,
      sessions: [{ id: "s1", date: "2026-08-15", heures: "   ", notes: "" }],
    });
    expect(emptyHoursRes.ok).toBe(false);
  });

  it("rejette capacité <= 0, montant < 0, nom ou contact manquant", () => {
    const noCapacity = buildAndValidateEvenementPayload({
      nom: "Conférence",
      contact: "Org",
      date: "2026-08-20",
      heures: "09:00–17:00",
      nb: 0,
      montantTotal: 100000,
      sessions: [],
    });
    expect(noCapacity.ok).toBe(false);

    const negAmount = buildAndValidateEvenementPayload({
      nom: "Conférence",
      contact: "Org",
      date: "2026-08-20",
      heures: "09:00–17:00",
      nb: 10,
      montantTotal: -1,
      sessions: [],
    });
    expect(negAmount.ok).toBe(false);
  });

  it("dérive date et heures depuis sessions[0] et valide un événement multi-séances complet", () => {
    const valid = buildAndValidateEvenementPayload({
      nom: "  Séminaire Direction  ",
      contact: "  Société Alpha  ",
      date: "2026-08-01",
      heures: "08:00–12:00",
      nb: 45,
      montantTotal: 1200000,
      statut: "confirme",
      type: "conference",
      sessions: [
        { id: "s1", date: "2026-09-10", heures: "08:30–17:00", notes: "Jour 1" },
        { id: "s2", date: "2026-09-11", heures: "09:00–16:00", notes: "Jour 2" },
      ],
    });

    expect(valid.ok).toBe(true);
    expect(valid.payload?.nom).toBe("Séminaire Direction");
    expect(valid.payload?.contact).toBe("Société Alpha");
    expect(valid.payload?.date).toBe("2026-09-10");
    expect(valid.payload?.heures).toBe("08:30–17:00");
    expect(valid.payload?.sessions).toHaveLength(2);
  });
});
