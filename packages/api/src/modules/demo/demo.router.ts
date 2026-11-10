import { db } from "@acme/db/client";

import { demoUserId } from "../../lib/demo";
import { createDemoRepository } from "./demo.repository";
import { createDemoService } from "./demo.service";

const demo = createDemoService({
  repository: createDemoRepository(db),
  demoUserId: demoUserId(),
});

/** For the nightly cron route: reseed the demo barber. */
export const resetDemo = () => demo.reset();
