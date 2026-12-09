import { useQuery } from "@tanstack/react-query";
import { MouvementStock, TypeMouvementStock } from "@shared/api";
import { toHotelYMD } from "@shared/hotelDates";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection } from "./utils";
import { limit, orderBy, QueryConstraint, where } from "firebase/firestore";

export const MOUVEMENTS_STOCK_COLLECTION = "mouvements-stock";

export const mouvementsStockKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, MOUVEMENTS_STOCK_COLLECTION),
  filtered: (
    tenantId: string | null | undefined,
    uid: string | null | undefined,
    options?: { produitId?: string; moisYMD?: string; limitCount?: number }
  ) =>
    tenantKey(
      tenantId,
      uid,
      MOUVEMENTS_STOCK_COLLECTION,
      options?.produitId || "all",
      options?.moisYMD || "all",
      String(options?.limitCount ?? 200)
    ),
};

export interface BuildMouvementStockInput {
  produitId: string;
  produitNom?: string;
  unite?: string;
  type: TypeMouvementStock;
  quantite: number;
  delta?: number;
  factureId?: string;
  commandeId?: string;
  note?: string;
  userId?: string;
  date?: string | Date;
}

/**
 * Construit un enregistrement append-only normalisé pour `mouvements-stock` (E11, T05).
 */
export function buildMouvementStockDoc(
  input: BuildMouvementStockInput
): Omit<MouvementStock, "id"> {
  const absQty = Math.abs(Number(input.quantite));
  if (!Number.isFinite(absQty) || absQty <= 0) {
    throw new Error("La quantité d'un mouvement de stock doit être strictement positive.");
  }

  const d = input.date ? new Date(input.date) : new Date();
  const createdAt = isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  const dateYMD = toHotelYMD(createdAt);
  const moisYMD = dateYMD.slice(0, 7);

  let delta: number;
  if (typeof input.delta === "number" && Number.isFinite(input.delta)) {
    delta = input.delta;
  } else if (input.type === "Achat" || input.type === "Restitution") {
    delta = absQty;
  } else {
    delta = -absQty;
  }

  const docData: Omit<MouvementStock, "id"> = {
    produitId: input.produitId,
    type: input.type,
    quantite: absQty,
    delta,
    dateYMD,
    moisYMD,
    createdAt,
  };

  if (input.produitNom) docData.produitNom = input.produitNom;
  if (input.unite) docData.unite = input.unite;
  if (input.factureId) docData.factureId = input.factureId;
  if (input.commandeId) docData.commandeId = input.commandeId;
  if (input.note) docData.note = input.note;
  if (input.userId) docData.userId = input.userId;

  return docData;
}

/**
 * Hook de lecture bornée sur le journal append-only `mouvements-stock`.
 */
export function useMouvementsStock(options?: {
  produitId?: string;
  moisYMD?: string;
  limitCount?: number;
}) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  const limitCount = options?.limitCount ?? 200;

  return useQuery({
    queryKey: mouvementsStockKeys.filtered(tenantId, user?.uid, options),
    queryFn: async () => {
      if (!tenantId) return [];
      const constraints: QueryConstraint[] = [];
      if (options?.produitId) {
        constraints.push(where("produitId", "==", options.produitId));
      }
      if (options?.moisYMD) {
        constraints.push(where("moisYMD", "==", options.moisYMD));
      }
      constraints.push(limit(limitCount));

      try {
        const rows = await fetchCollection<MouvementStock>(
          tenantId,
          MOUVEMENTS_STOCK_COLLECTION,
          ...constraints
        );
        return [...rows].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      } catch {
        // Fallback ADR-003 si index composite absent ou documents legacy
        const fallbackConstraints: QueryConstraint[] = options?.produitId
          ? [where("produitId", "==", options.produitId), limit(limitCount)]
          : [orderBy("createdAt", "desc"), limit(limitCount)];
        const rows = await fetchCollection<MouvementStock>(
          tenantId,
          MOUVEMENTS_STOCK_COLLECTION,
          ...fallbackConstraints
        );
        const filtered = options?.moisYMD
          ? rows.filter((r) => (r.moisYMD || toHotelYMD(r.createdAt).slice(0, 7)) === options.moisYMD)
          : rows;
        return [...filtered].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      }
    },
    enabled: !!tenantId,
  });
}
