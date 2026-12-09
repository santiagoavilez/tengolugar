import type { ComponentProps } from "react";
import { useEffect, useRef } from "react";

import type { CopilotExchange } from "./agenda-copilot-answer";
import { CopilotExchangeItem } from "./copilot-exchange-item";

type ProposalActions = NonNullable<
  ComponentProps<typeof CopilotExchangeItem>["proposalActions"]
>;

/** Every exchange since the page was opened, oldest first, with the last one in view. */
export function CopilotConversation({
  exchanges,
  proposalActions,
}: {
  exchanges: CopilotExchange[];
  proposalActions: ProposalActions;
}) {
  const last = useRef<HTMLDivElement>(null);
  // Aligned to the question, so a long answer is read from its beginning.
  useEffect(() => {
    last.current?.scrollIntoView({ block: "start" });
  }, [exchanges, proposalActions.error]);

  return (
    <div className="space-y-6">
      {exchanges.map((exchange, index) => {
        const isLast = index === exchanges.length - 1;
        return (
          // The list only grows or is cleared, so the index is a stable key.
          <CopilotExchangeItem
            key={index}
            ref={isLast ? last : undefined}
            exchange={exchange}
            proposalActions={isLast ? proposalActions : undefined}
          />
        );
      })}
    </div>
  );
}
