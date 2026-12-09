import { describe, expect, it } from "vitest";
import {
  convertStockValuesForUnitChange,
  getUnitConversionFactor,
} from "./stockUnits";

describe("shared/domain/stockUnits — Conversions & incompatibilités d'unités (M09)", () => {
  it("calcule les facteurs exacts pour les unités compatibles masse et volume", () => {
    expect(getUnitConversionFactor("kg", "g")).toEqual({
      compatible: true,
      factor: 1000,
      group: "mass",
    });
    expect(getUnitConversionFactor("g", "kg")).toEqual({
      compatible: true,
      factor: 0.001,
      group: "mass",
    });
    expect(getUnitConversionFactor("L", "cl")).toEqual({
      compatible: true,
      factor: 100,
      group: "volume",
    });
    expect(getUnitConversionFactor("L", "ml")).toEqual({
      compatible: true,
      factor: 1000,
      group: "volume",
    });
    expect(getUnitConversionFactor("cl", "ml")).toEqual({
      compatible: true,
      factor: 10,
      group: "volume",
    });
    expect(getUnitConversionFactor("ml", "L")).toEqual({
      compatible: true,
      factor: 0.001,
      group: "volume",
    });
  });

  it("détecte les conversions incompatibles (ex. kg -> pack ou L -> bouteille)", () => {
    expect(getUnitConversionFactor("kg", "pack").compatible).toBe(false);
    expect(getUnitConversionFactor("kg", "pack").factor).toBeNull();
    expect(getUnitConversionFactor("L", "bouteille").compatible).toBe(false);
    expect(getUnitConversionFactor("kg", "L").compatible).toBe(false);

    // Identité autorisée même pour unité personnalisée
    expect(getUnitConversionFactor("pack", "PACK")).toEqual({
      compatible: true,
      factor: 1,
      group: "other",
    });
  });

  it("convertit stock, stockTheorique, seuilMin et prixUnitaire proportionnellement", () => {
    const converted = convertStockValuesForUnitChange(
      {
        stock: 2.5,
        stockTheorique: 3,
        seuilMin: 0.5,
        prixUnitaire: 12000,
      },
      1000 // kg -> g
    );

    expect(converted.stock).toBe(2500);
    expect(converted.stockTheorique).toBe(3000);
    expect(converted.seuilMin).toBe(500);
    expect(converted.prixUnitaire).toBe(12);
  });
});
