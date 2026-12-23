// Jobs Board: every job the customer has accepted, from Approvals onwards, each
// with its job number. Leads to Proposal are on the Lead Board (LeadsPage); both
// are the same StageBoard.

import StageBoard from "@/features/pipeline/StageBoard";
import { LEAD_BOARD_LAST_STAGE } from "@/constants/stages";

export default function PipelinePage() {
  return <StageBoard title="Jobs Board" minStage={LEAD_BOARD_LAST_STAGE + 1} />;
}
