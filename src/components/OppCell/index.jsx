// Opportunity table cell: avatar, customer name and number (the job number too once the job is signed).

import Avatar from "@/components/Avatar";
import { oppNumbers, oppTitle } from "@/helpers/opportunity";

export default function OppCell({ opp }) {
  const name = oppTitle(opp);
  const numbers = oppNumbers(opp);
  return (
    <div className="cell-with-avatar">
      <Avatar name={name} />
      <div>
        <div className="row-title">{name}</div>
        {numbers ? <div className="row-meta">{numbers}</div> : null}
      </div>
    </div>
  );
}
