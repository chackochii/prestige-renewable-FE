// Page title and right-hand actions. `description` is accepted but not shown:
// pages stay uncluttered without a lede under the title.

export default function PageHeader({ title, actions }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
      </div>
      {actions ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{actions}</div> : null}
    </div>
  );
}
