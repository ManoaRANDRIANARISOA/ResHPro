import { describe, expect, it } from "vitest";
import {
  computeSubscriptionSubUntilMs,
  getSubscriptionDetails,
  type TenantSubscription,
} from "./tenant";

describe("shared/tenant getSubscriptionDetails & computeSubscriptionSubUntilMs (M03 & ADR-001)", () => {
  it("retourne suspended/isBlocked=true même sans endDate quand status=suspended", () => {
    const details = getSubscriptionDetails({
      status: "suspended",
      startDate: "",
      endDate: "",
      plan: "premium",
      suspendedReason: "Impayé",
    });

    expect(details.status).toBe("suspended");
    expect(details.isBlocked).toBe(true);
    expect(details.daysRemaining).toBe(0);
    expect(details.suspendedReason).toBe("Impayé");
  });

  it("gère la borne du jour d'expiration sans -0 ni décalage de fuseau UTC+3", () => {
    const sub: TenantSubscription = {
      status: "active",
      startDate: "2026-01-01",
      endDate: "2026-06-10",
      plan: "premium",
    };

    // 2026-06-10T20:59:00Z = 2026-06-10 23:59 à Madagascar (UTC+3) -> jour d'expiration
    const sameDayDetails = getSubscriptionDetails(sub, "2026-06-10T20:59:00Z");
    expect(sameDayDetails.daysRemaining).toBe(0);
    expect(Object.is(sameDayDetails.daysRemaining, -0)).toBe(false);
    expect(sameDayDetails.isExpired).toBe(false);
    expect(sameDayDetails.isGracePeriod).toBe(false);
    expect(sameDayDetails.isBlocked).toBe(false);
    expect(sameDayDetails.status).toBe("expiring_soon");

    // 2026-06-10T21:00:00Z = 2026-06-11 00:00 à Madagascar (UTC+3) -> jour +1 de grâce
    const nextDayDetails = getSubscriptionDetails(sub, "2026-06-10T21:00:00Z");
    expect(nextDayDetails.status).toBe("grace_period");
    expect(nextDayDetails.isExpired).toBe(true);
    expect(nextDayDetails.isGracePeriod).toBe(true);
    expect(nextDayDetails.graceDaysRemaining).toBe(5);
    expect(nextDayDetails.isBlocked).toBe(false);
  });

  it("calcule exactement la période de grâce par défaut (5 jours) et l'expiration après J+5", () => {
    const sub: TenantSubscription = {
      status: "active",
      startDate: "2026-01-01",
      endDate: "2026-06-10",
      plan: "standard",
    };

    const j5 = getSubscriptionDetails(sub, "2026-06-15");
    expect(j5.status).toBe("grace_period");
    expect(j5.graceDaysRemaining).toBe(1);
    expect(j5.isBlocked).toBe(false);

    const j6 = getSubscriptionDetails(sub, "2026-06-16");
    expect(j6.status).toBe("expired");
    expect(j6.isGracePeriod).toBe(false);
    expect(j6.graceDaysRemaining).toBe(0);
    expect(j6.isBlocked).toBe(true);
  });

  it("respecte graceDays=0 et expiredMode=readonly d'ADR-001", () => {
    const sub: TenantSubscription = {
      status: "trial",
      startDate: "2026-06-01",
      endDate: "2026-06-10",
      plan: "standard",
      graceDays: 0,
      expiredMode: "readonly",
    };

    const nextDay = getSubscriptionDetails(sub, "2026-06-11");
    expect(nextDay.status).toBe("expired");
    expect(nextDay.isBlocked).toBe(true);
    expect(nextDay.graceDaysRemaining).toBe(0);
    expect(nextDay.expiredMode).toBe("readonly");
  });

  it("computeSubscriptionSubUntilMs calcule la fin exacte de la grâce en UTC+3", () => {
    const sub: TenantSubscription = {
      status: "active",
      startDate: "2026-06-01",
      endDate: "2026-06-10",
      plan: "premium",
      graceDays: 5,
    };
    const subUntil = computeSubscriptionSubUntilMs(sub);
    // Fin du 2026-06-15 en UTC+3 = 2026-06-15T20:59:59.999Z
    expect(subUntil).toBe(Date.parse("2026-06-15T20:59:59.999Z"));
  });
});
