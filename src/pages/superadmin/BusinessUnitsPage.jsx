// Superadmin → Business units: create, rename, retire. ADM only.
// Only one business unit may exist (the backend refuses a second one), so the
// create button shows only while there is none.

import { useEffect, useState } from "react";
import { Building2, Plus } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import AdminNav from "@/components/AdminNav";
import Badge from "@/components/Badge";
import Modal from "@/components/Modal";
import EmptyState from "@/components/EmptyState";
import LoadMore from "@/components/LoadMore";
import BusinessUnitFormModal from "@/features/admin/BusinessUnitFormModal";
import { brandLabel, unitBrand } from "@/helpers/brand";
import { formatPercent } from "@/utils/formatCurrency";
import { useAppDispatch } from "@/store";
import { createBusinessUnit, removeBusinessUnit, updateBusinessUnit } from "@/slices/businessUnitsSlice";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { useIncrementalList } from "@/hooks/useIncrementalList";
import { useNotifications } from "@/hooks/useNotifications";

const TONE = { active: "success", configured: "info", inactive: "neutral" };
const MAX_UNITS = 1;

export default function BusinessUnitsPage() {
  const dispatch = useAppDispatch();
  const { units, unit: current, status, error } = useBusinessUnit();
  const { notify } = useNotifications();
  const [modal, setModal] = useState(null); // "new" | { edit } | { delete }

  // A failed load shows as a toast, not a box on the page.
  useEffect(() => {
    if (error) notify(error, "danger");
  }, [error, notify]);
  // Shown a slice at a time. Every unit is still fetched — the same list feeds
  // the sidebar's unit switcher, so paging the request would leave units a
  // person can work in unreachable.
  const { shown, loaded, total, hasMore, showMore } = useIncrementalList(units, { step: 25 });
  // Wait for the list before offering Create, so the button never flashes up
  // while the existing unit is still loading.
  const canCreate = status === "succeeded" && units.length < MAX_UNITS;

  const save = async (body) => {
    if (modal?.edit) {
      await dispatch(updateBusinessUnit({ id: modal.edit.id, body })).unwrap();
      notify("Business unit updated");
    } else {
      const created = await dispatch(createBusinessUnit(body)).unwrap();
      notify(`${created.code} created`);
    }
  };

  const remove = async () => {
    try {
      await dispatch(removeBusinessUnit(modal.delete.id)).unwrap();
      notify(`${modal.delete.code} deleted`, "info");
    } catch (err) {
      notify(typeof err === "string" ? err : err?.message, "danger");
    } finally {
      setModal(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Business units"
        description="The companies this platform runs. Creating or removing a unit is reserved for the system administrator; each unit's workflow settings are edited under Admin → Unit settings."
        actions={
          canCreate ? (
            <button type="button" className="btn btn-primary" onClick={() => setModal("new")}>
              <Plus size={16} /> Business unit
            </button>
          ) : null
        }
      />
      <AdminNav />

      <div className="card card-pad">
        {units.length === 0 ? (
          <EmptyState icon={<Building2 size={28} strokeWidth={1.5} />} title="No business units" body="Create the first unit to start capturing leads." />
        ) : (
          <div className="table-wrap">
            <p className="row-meta" style={{ margin: "0 0 10px" }}>
              Only one business unit is allowed, so a new one can't be created. Edit the unit below instead.
            </p>
            <table className="table stack">
              <thead>
                <tr>
                  <th>Unit</th>
                  <th>Status</th>
                  <th>Timezone</th>
                  <th>Margin floor</th>
                  <th>Stages</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => (
                  <tr key={u.id}>
                    <td data-label="Unit">
                      <div className="row-title">
                        {u.name}
                        {current?.id === u.id ? " · current" : ""}
                      </div>
                      <div className="row-meta">
                        {u.code}
                        {u.legalName ? ` · ${u.legalName}` : ""}
                        {` · ${brandLabel(unitBrand(u))}`}
                      </div>
                    </td>
                    <td data-label="Status">
                      <Badge tone={TONE[u.status] || "neutral"}>{u.status}</Badge>
                    </td>
                    <td data-label="Timezone">{u.timezone}</td>
                    <td data-label="Margin floor">{formatPercent(u.marginFloor, 0)}</td>
                    <td data-label="Stages">{Array.isArray(u.enabledStages) ? `${u.enabledStages.length} of 9` : "-"}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal({ edit: u })}>
                        Edit
                      </button>{" "}
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => setModal({ delete: u })}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <LoadMore loaded={loaded} total={total} hasMore={hasMore} onMore={showMore} noun="business units" />
          </div>
        )}
      </div>

      {modal === "new" || modal?.edit ? (
        <BusinessUnitFormModal unit={modal?.edit || null} onClose={() => setModal(null)} onSave={save} />
      ) : null}
      {modal?.delete ? (
        <Modal
          title="Delete business unit"
          confirmClose={false}
          body={`Delete ${modal.delete.name} (${modal.delete.code})? Only units with no opportunities can be removed - otherwise set the status to inactive.`}
          onClose={() => setModal(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={remove}>
                Delete
              </button>
            </>
          }
        />
      ) : null}
    </>
  );
}
