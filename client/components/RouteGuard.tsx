import { PropsWithChildren } from "react";
import { Navigate } from "react-router-dom";
import { Role } from "@shared/api";
import { useTenant } from "@/contexts/TenantContext";
import { useRBAC } from "@/hooks/useRBAC";

export default function RouteGuard({
  allowed,
  children,
}: PropsWithChildren<{ allowed: Role[] }>) {
  const { role } = useRBAC();
  const { tenantId } = useTenant();
  if (!allowed.includes(role)) {
    return <Navigate to={`/${tenantId}/dashboard?notice=forbidden`} replace />;
  }
  return <>{children}</>;
}
