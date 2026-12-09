import type { StockProduit } from "../api";

export interface UnitConversionResult {
  compatible: boolean;
  factor: number | null;
  group: "mass" | "volume" | "other";
}

const UNIT_GROUPS: Record<string, { group: "mass" | "volume"; baseFactor: number }> = {
  // Masse (base = gramme)
  kg: { group: "mass", baseFactor: 1000 },
  kilogramme: { group: "mass", baseFactor: 1000 },
  kilogrammes: { group: "mass", baseFactor: 1000 },
  g: { group: "mass", baseFactor: 1 },
  gr: { group: "mass", baseFactor: 1 },
  gramme: { group: "mass", baseFactor: 1 },
  grammes: { group: "mass", baseFactor: 1 },

  // Volume (base = millilitre)
  l: { group: "volume", baseFactor: 1000 },
  litre: { group: "volume", baseFactor: 1000 },
  litres: { group: "volume", baseFactor: 1000 },
  cl: { group: "volume", baseFactor: 10 },
  centilitre: { group: "volume", baseFactor: 10 },
  centilitres: { group: "volume", baseFactor: 10 },
  ml: { group: "volume", baseFactor: 1 },
  millilitre: { group: "volume", baseFactor: 1 },
  millilitres: { group: "volume", baseFactor: 1 },
};

function roundStockNumber(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function normalizeStockUnitKey(unit?: string | null): string {
  return (unit || "").trim().toLowerCase();
}

/**
 * Calcule le facteur de conversion multiplicatif exact entre deux unités de stock (M09).
 * Ex. getUnitConversionFactor("kg", "g") => { compatible: true, factor: 1000, group: "mass" }
 *     getUnitConversionFactor("kg", "pack") => { compatible: false, factor: null, group: "other" }
 */
export function getUnitConversionFactor(
  fromUnit: string,
  toUnit: string
): UnitConversionResult {
  const normFrom = normalizeStockUnitKey(fromUnit);
  const normTo = normalizeStockUnitKey(toUnit);

  if (normFrom && normFrom === normTo) {
    const info = UNIT_GROUPS[normFrom];
    return {
      compatible: true,
      factor: 1,
      group: info ? info.group : "other",
    };
  }

  const fromSpec = UNIT_GROUPS[normFrom];
  const toSpec = UNIT_GROUPS[normTo];

  if (!fromSpec || !toSpec || fromSpec.group !== toSpec.group) {
    return {
      compatible: false,
      factor: null,
      group: "other",
    };
  }

  return {
    compatible: true,
    factor: fromSpec.baseFactor / toSpec.baseFactor,
    group: fromSpec.group,
  };
}

/**
 * Convertit les grandeurs d'un StockProduit lors d'un changement d'unité compatible.
 * Les quantités (stock, stockTheorique, seuilMin) sont multipliées par `factor`
 * et le prix unitaire est divisé par `factor`.
 */
export function convertStockValuesForUnitChange(
  product: Pick<StockProduit, "stock" | "stockTheorique" | "seuilMin" | "prixUnitaire">,
  factor: number
) {
  if (!Number.isFinite(factor) || factor <= 0) {
    throw new Error("Facteur de conversion d'unité invalide.");
  }

  const nextStock = roundStockNumber(Number(product.stock ?? 0) * factor);
  const currentTheory =
    typeof product.stockTheorique === "number" && Number.isFinite(product.stockTheorique)
      ? product.stockTheorique
      : Number(product.stock ?? 0);
  const nextTheory = roundStockNumber(currentTheory * factor);
  const nextSeuilMin = roundStockNumber(Number(product.seuilMin ?? 0) * factor);
  const nextPrixUnitaire =
    typeof product.prixUnitaire === "number" && Number.isFinite(product.prixUnitaire)
      ? Math.round((product.prixUnitaire / factor) * 1000) / 1000
      : undefined;

  return {
    stock: nextStock,
    stockTheorique: nextTheory,
    seuilMin: nextSeuilMin,
    ...(nextPrixUnitaire !== undefined ? { prixUnitaire: nextPrixUnitaire } : {}),
  };
}
