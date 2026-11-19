"use client";

import { env } from "~/env";
import { useDeploymentUpdate } from "~/lib/use-deployment-update";
import { DeploymentUpdate } from "./deployment-update";

export function DeploymentUpdateContainer() {
  const available = useDeploymentUpdate(env.NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID);
  if (!available) return null;
  return <DeploymentUpdate onUpdate={() => location.reload()} />;
}
