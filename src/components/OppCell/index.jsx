// Opportunity table cell: avatar, customer name and lead number.

import Avatar from "@/components/Avatar";
import { oppTitle } from "@/helpers/opportunity";

export default function OppCell({ opp }) {
  const name = oppTitle(opp);
  return (
    <div className="cell-with-avatar">
      <Avatar name={name} />
      <div>
        <div className="row-title">{name}</div>
        {opp?.number && opp.number !== name ? <div className="row-meta">{opp.number}</div> : null}
      </div>
    </div>
  );
}
