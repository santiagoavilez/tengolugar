import { createClerkClient } from "@clerk/backend";

import type { OrgMembershipPort } from "./professional.service";

export const createClerkOrgMembershipPort = (
  secretKey: string,
): OrgMembershipPort => {
  const clerk = createClerkClient({ secretKey });
  return {
    isMember: async (orgId, userId) => {
      const { totalCount } =
        await clerk.organizations.getOrganizationMembershipList({
          organizationId: orgId,
          userId: [userId],
          limit: 1,
        });
      return totalCount > 0;
    },
  };
};
