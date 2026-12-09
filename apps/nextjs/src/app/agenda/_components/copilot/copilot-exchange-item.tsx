import type { ComponentProps, Ref } from "react";
import { memo } from "react";

import type { CopilotExchange } from "./agenda-copilot-answer";
import { CopilotAnswer } from "./agenda-copilot-answer";

/**
 * One question and its answer. Memoized: an earlier exchange keeps the same
 * object and gets no actions, so typing in the field does not redraw it.
 */
export const CopilotExchangeItem = memo(function CopilotExchangeItem({
  exchange: { question, answer },
  proposalActions,
  ref,
}: {
  exchange: CopilotExchange;
  /** Only for the last exchange: the one card that can be confirmed. */
  proposalActions?: ComponentProps<typeof CopilotAnswer>["proposalActions"];
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div ref={ref} className="scroll-mt-4 space-y-4">
      <p className="ml-auto w-fit max-w-[85%] break-words rounded-2xl bg-secondary px-4 py-2.5">
        {question}
      </p>
      <div className="space-y-3 leading-relaxed">
        <CopilotAnswer answer={answer} proposalActions={proposalActions} />
      </div>
    </div>
  );
});
