import { describe, it, expect } from "vitest";
import { resolveSuperAdminGateState } from "./SuperAdminGuard";

describe("SuperAdminGuard — Contrôle d'accès /superadmin", () => {
  it("reste en chargement tant que isLoading est vrai", () => {
    expect(resolveSuperAdminGateState(true, false, null)).toBe("loading");
    expect(resolveSuperAdminGateState(true, true, { superAdmin: true })).toBe("loading");
  });

  it("exige une authentification si non connecté", () => {
    expect(resolveSuperAdminGateState(false, false, null)).toBe("login");
    expect(resolveSuperAdminGateState(false, true, null)).toBe("login");
  });

  it("refuse l'accès aux comptes locataires ou sans claim superAdmin === true", () => {
    expect(resolveSuperAdminGateState(false, true, { superAdmin: false })).toBe("forbidden");
  });

  it("autorise uniquement les comptes ayant superAdmin === true", () => {
    expect(resolveSuperAdminGateState(false, true, { superAdmin: true })).toBe("authorized");
  });
});
