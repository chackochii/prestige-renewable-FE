// Jobs Board: every job the customer has accepted, from Approvals onwards, each
// with its job number. Leads to Proposal are on the Lead Board (LeadsPage); both
// are the same StageBoard. Finished (Closed) jobs stay on the Jobs Board, badged
// Closed, for tracking: it opens on "Active + closed"; Lost jobs are one filter away.

import StageBoard from "@/features/pipeline/StageBoard";
import { ACTIVE_AND_CLOSED, LEAD_BOARD_LAST_STAGE } from "@/constants/stages";

export default function PipelinePage() {
  return <StageBoard title="Jobs Board" minStage={LEAD_BOARD_LAST_STAGE + 1} defaultLifecycle={ACTIVE_AND_CLOSED} />;
}
