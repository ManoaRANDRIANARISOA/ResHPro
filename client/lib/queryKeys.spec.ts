import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { tenantKey } from "./queryKeys";

vi.mock("@/services/firebase", () => ({
  db: {},
}));
vi.mock("@/services/firebase-auth", () => ({
  auth: {},
}));
vi.mock("@/contexts/TenantContext", () => ({
  useTenant: () => ({ tenantId: null, config: null }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: null }),
}));

import { chambresKeys } from "@/services/firestore/chambres";
import { clientsKeys } from "@/services/firestore/clients";
import { commandesKeys } from "@/services/firestore/commandes";
import { eventsKeys } from "@/services/firestore/evenements";
import { facturesKeys } from "@/services/firestore/factures";
import { fichesTechniquesKeys } from "@/services/firestore/fiches-techniques";
import { menuKeys } from "@/services/firestore/menu";
import { reservationsKeys } from "@/services/firestore/reservations";
import { rhKeys } from "@/services/firestore/rh";
import { stockKeys } from "@/services/firestore/stock";
import { tablesKeys } from "@/services/firestore/tables";
import { usersKeys } from "@/services/firestore/utilisateurs";

describe("client/lib/queryKeys — Isolation cache React Query multi-tenant (E02)", () => {
  it("isole les entrées QueryClient entre tenant A, tenant B et deux utilisateurs sur le même poste", async () => {
    const qc = new QueryClient();

    qc.setQueryData(facturesKeys.all("tenant-a", "user-1"), [{ id: "fa-1" }]);
    qc.setQueryData(facturesKeys.all("tenant-b", "user-1"), [{ id: "fb-1" }]);
    qc.setQueryData(facturesKeys.all("tenant-a", "user-2"), [{ id: "fa-2" }]);

    expect(qc.getQueryData(facturesKeys.all("tenant-a", "user-1"))).toEqual([{ id: "fa-1" }]);
    expect(qc.getQueryData(facturesKeys.all("tenant-b", "user-1"))).toEqual([{ id: "fb-1" }]);
    expect(qc.getQueryData(facturesKeys.all("tenant-a", "user-2"))).toEqual([{ id: "fa-2" }]);

    await qc.invalidateQueries({ queryKey: facturesKeys.all("tenant-a", "user-1") });
    expect(qc.getQueryState(facturesKeys.all("tenant-a", "user-1"))?.isInvalidated).toBe(true);
    expect(qc.getQueryState(facturesKeys.all("tenant-b", "user-1"))?.isInvalidated).toBe(false);
    expect(qc.getQueryState(facturesKeys.all("tenant-a", "user-2"))?.isInvalidated).toBe(false);

    qc.clear();
    expect(qc.getQueryData(facturesKeys.all("tenant-a", "user-1"))).toBeUndefined();
    expect(qc.getQueryData(facturesKeys.all("tenant-b", "user-1"))).toBeUndefined();
  });

  it("préfixe les 12 services Firestore par tenantId et uid", () => {
    const keys = [
      chambresKeys.all("t1", "u1"),
      chambresKeys.maintenance("t1", "u1"),
      clientsKeys.all("t1", "u1"),
      commandesKeys.byReservation("t1", "u1", "res-1"),
      eventsKeys.all("t1", "u1"),
      facturesKeys.all("t1", "u1"),
      fichesTechniquesKeys.byMenuItem("t1", "u1", "menu-1"),
      menuKeys.all("t1", "u1"),
      reservationsKeys.hebergement("t1", "u1"),
      rhKeys.bulletins("t1", "u1", "2026-06"),
      stockKeys.all("t1", "u1"),
      tablesKeys.all("t1", "u1"),
      usersKeys.all("t1", "u1"),
    ];

    for (const k of keys) {
      expect(k.slice(0, 3)).toEqual(["tenant", "t1", "u1"]);
    }
    expect(tenantKey(null, undefined, "demo")).toEqual([
      "tenant",
      "__no_tenant__",
      "__anon__",
      "demo",
    ]);
  });
});
