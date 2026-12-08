/**
 * Fabrique centralisée de clés React Query isolées par locataire et par utilisateur (E02, ADR-004).
 * Empêche toute fuite mémoire inter-tenant ou inter-compte sur un poste partagé.
 */
export function tenantKey(
  tenantId: string | null | undefined,
  uid: string | null | undefined,
  ...parts: readonly unknown[]
): readonly unknown[] {
  return ["tenant", tenantId ?? "__no_tenant__", uid ?? "__anon__", ...parts] as const;
}
