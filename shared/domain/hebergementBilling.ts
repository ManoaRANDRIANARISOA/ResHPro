import type { Chambre, FactureLigne, Reservation, Stay } from "../api";
import { diffNightsYMD, formatHotelDate, toHotelYMD } from "../hotelDates";
import { DEFAULT_HEBERGEMENT_TAXES, type HebergementTaxe } from "../tenant";

export interface HebergementBillingSummary {
  roomLines: FactureLigne[];
  formulaLines: FactureLigne[];
  taxLines: FactureLigne[];
  lignes: FactureLigne[];
  roomsTotal: number;
  formulaTotal: number;
  taxesTotal: number;
  total: number;
}

/**
 * Calcule de façon pure et déterministe (calendrier civil UTC+3, T01 ADR-001)
 * l'ensemble des lignes de facturation hébergement pour un ensemble de séjours ciblés.
 */
export function calculateHebergementInvoiceLines(
  stays: Stay[],
  roomsMap: Record<string, Chambre | undefined> | Map<string, Chambre>,
  taxesList: HebergementTaxe[] | undefined,
  reservation: Pick<Reservation, "nbPersonnes" | "packNom" | "packPrix" | "packTypeCalcul">
): HebergementBillingSummary {
  const roomLines: FactureLigne[] = [];
  const formulaLines: FactureLigne[] = [];
  const taxLines: FactureLigne[] = [];

  let roomsTotal = 0;
  let formulaTotal = 0;
  let taxesTotal = 0;

  const effectiveTaxes = (
    taxesList && taxesList.length > 0 ? taxesList : DEFAULT_HEBERGEMENT_TAXES
  ).filter((t) => t.actif);

  const getRoom = (chambreId: string): Chambre | undefined =>
    roomsMap instanceof Map ? roomsMap.get(chambreId) : roomsMap[chambreId];

  for (const stay of stays) {
    const room = getRoom(stay.chambreId);
    const startYMD = toHotelYMD(stay.dateDebut);
    const rawEndYMD = toHotelYMD(stay.dateFin || stay.dateDebut) || startYMD;
    const nights = startYMD && rawEndYMD ? diffNightsYMD(startYMD, rawEndYMD) : Math.max(1, stay.nuits || 1);

    const startLabel = startYMD ? formatHotelDate(startYMD) : formatHotelDate(stay.dateDebut);
    const endLabel = rawEndYMD ? formatHotelDate(rawEndYMD) : formatHotelDate(stay.dateFin || stay.dateDebut);

    const tarif = stay.tarifBase ?? room?.tarif_base ?? 0;
    const roomNumber = room?.numero ?? stay.chambreId;
    const stayPeriodLabel = `Séjour du ${startLabel} au ${endLabel} — ${roomNumber}`;

    // 1. Ligne Nuitée
    const roomMontant = tarif * nights;
    roomsTotal += roomMontant;
    roomLines.push({
      stayId: stay.id,
      stayPeriodText: stayPeriodLabel,
      description: `Nuitée ${roomNumber} (${startLabel} – ${endLabel})`,
      qte: nights,
      pu: tarif,
    });

    // 2. Ligne Pack / Formule
    const packNom = stay.packNom || reservation.packNom;
    const packPrix = stay.packPrix ?? reservation.packPrix;
    const packTypeCalcul = stay.packTypeCalcul || reservation.packTypeCalcul;
    const nbPersons = stay.nbPersonnes || reservation.nbPersonnes || 1;

    if (packNom && packPrix && packPrix > 0) {
      if (packTypeCalcul === "par_personne_nuit") {
        const qty = nights * nbPersons;
        formulaTotal += packPrix * qty;
        formulaLines.push({
          stayId: stay.id,
          stayPeriodText: stayPeriodLabel,
          description: `Formule ${packNom} (${nbPersons} pers. × ${nights} nuit${nights > 1 ? "s" : ""})`,
          qte: qty,
          pu: packPrix,
        });
      } else if (packTypeCalcul === "par_chambre_nuit") {
        formulaTotal += packPrix * nights;
        formulaLines.push({
          stayId: stay.id,
          stayPeriodText: stayPeriodLabel,
          description: `Formule ${packNom} (${nights} nuit${nights > 1 ? "s" : ""})`,
          qte: nights,
          pu: packPrix,
        });
      } else {
        formulaTotal += packPrix;
        formulaLines.push({
          stayId: stay.id,
          stayPeriodText: stayPeriodLabel,
          description: `Formule ${packNom} (Forfait séjour)`,
          qte: 1,
          pu: packPrix,
        });
      }
    }

    // 3. Taxes variables OU fixes avec scope === "per_stay"
    for (const taxe of effectiveTaxes) {
      if (taxe.typeCalcul === "fixe") {
        const scope = taxe.scope ?? "per_reservation";
        if (scope === "per_stay") {
          taxesTotal += taxe.montant;
          taxLines.push({
            stayId: stay.id,
            stayPeriodText: stayPeriodLabel,
            description: taxe.nom,
            qte: 1,
            pu: taxe.montant,
          });
        }
        continue;
      }

      let qte = 1;
      let desc = taxe.nom;
      if (taxe.typeCalcul === "par_nuitee") {
        qte = nights;
        desc = `${taxe.nom} (${nights} nuit${nights > 1 ? "s" : ""})`;
      } else if (taxe.typeCalcul === "par_chambre_nuitee") {
        qte = nights;
        desc = `${taxe.nom} (${nights} nuit${nights > 1 ? "s" : ""})`;
      } else if (taxe.typeCalcul === "par_personne_nuitee") {
        qte = nights * nbPersons;
        desc = `${taxe.nom} (${nbPersons} pers. × ${nights} nuit${nights > 1 ? "s" : ""})`;
      }

      taxesTotal += taxe.montant * qte;
      taxLines.push({
        stayId: stay.id,
        stayPeriodText: stayPeriodLabel,
        description: desc,
        qte,
        pu: taxe.montant,
      });
    }
  }

  // 4. T01 : Taxes fixes avec portée "per_reservation" (défaut) appliquées UNE SEULE FOIS par facture
  if (stays.length > 0) {
    for (const taxe of effectiveTaxes) {
      if (taxe.typeCalcul === "fixe" && (taxe.scope ?? "per_reservation") === "per_reservation") {
        taxesTotal += taxe.montant;
        taxLines.push({
          description: taxe.nom,
          qte: 1,
          pu: taxe.montant,
        });
      }
    }
  }

  const total = roomsTotal + formulaTotal + taxesTotal;
  return {
    roomLines,
    formulaLines,
    taxLines,
    lignes: [...roomLines, ...formulaLines, ...taxLines],
    roomsTotal,
    formulaTotal,
    taxesTotal,
    total,
  };
}
