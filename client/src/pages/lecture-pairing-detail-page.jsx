import { useState } from 'react';
import { Save } from 'lucide-react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { WeeklyGrid } from '../components/weekly-grid.jsx';
import { formatTimeRange } from '../config/guc-slots.js';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getLecturePairingOffering, updateLecturePairing } from '../services/lecture-pairing-service.js';
import { findOfferingClashes, offeringScheduleBoxes, sortGroups } from '../utils/offering-schedule.js';
import '../styles/lecture-pairings.css';

const idOf = (record) => String(record?._id ?? record?.id ?? record ?? '');
const sessionsText = (slot) => (slot.sessions ?? []).map((session) => `${session.day}, ${formatTimeRange(session.startTime, session.endTime)}`).join('; ');

// The clashes this pairing would create, using the same rule as the server
const clashesFor = (slots, slot, lectureGroup) =>
  findOfferingClashes(slots.map((record) => (idOf(record) === idOf(slot) ? { ...record, lectureGroup } : record)))
    .filter((clash) => clash.slotId === idOf(slot));

// /lecture-pairings/:offeringId (sprint 1 feedback)
export default function LecturePairingDetailPage() {
  const { offeringId } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getLecturePairingOffering, [offeringId]);
  const [saved, setSaved] = useState(null);
  const [choices, setChoices] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [rowError, setRowError] = useState(null);
  const [warning, setWarning] = useState(null);
  const [message, setMessage] = useState('');

  const offering = saved ?? data;
  const slots = offering?.slots ?? [];
  const lectures = sortGroups(slots.filter((slot) => slot.type === 'Lecture'));
  const pairable = sortGroups(slots.filter((slot) => slot.type !== 'Lecture'));
  const clashes = findOfferingClashes(slots);
  const clashingIds = new Set(clashes.map((clash) => clash.slotId));
  const code = offering?.courseId?.code ?? '';
  const backTo = `/lecture-pairings${params.get('term') ? `?${new URLSearchParams({ term: params.get('term') })}` : ''}`;

  const choiceFor = (slot) => choices[idOf(slot)] ?? (slot.lectureGroup == null ? '' : String(slot.lectureGroup));

  async function save(slot, lectureGroup) {
    setSavingId(idOf(slot));
    setRowError(null);
    setMessage('');
    try {
      const next = await updateLecturePairing(user, offeringId, idOf(slot), lectureGroup);
      setSaved(next);
      setChoices((current) => { const rest = { ...current }; delete rest[idOf(slot)]; return rest; });
      const clashing = clashesFor(next.slots, slot, lectureGroup).length > 0;
      setMessage(lectureGroup == null
        ? `${slot.type} group ${slot.groupNumber} is no longer paired with a lecture group.`
        : `${slot.type} group ${slot.groupNumber} now attends Lecture group ${lectureGroup}.${clashing ? ' The administrators were notified about the time conflict.' : ''}`);
    } catch (saveError) {
      setRowError({ slotId: idOf(slot), message: saveError.message });
      throw saveError;
    } finally {
      setSavingId(null);
    }
  }

  function requestSave(slot) {
    const value = choiceFor(slot);
    const lectureGroup = value === '' ? null : Number(value);
    const found = lectureGroup == null ? [] : clashesFor(slots, slot, lectureGroup);
    if (found.length) setWarning({ slot, lectureGroup, clashes: found });
    else save(slot, lectureGroup).catch(() => {});
  }

  const columns = [
    {
      key: 'group',
      label: 'Group',
      render: (slot) => <><strong>{slot.type} group {slot.groupNumber}</strong><div className="muted">{sessionsText(slot)}</div>{clashingIds.has(idOf(slot)) && <Badge tone="danger">Time conflict</Badge>}</>,
    },
    {
      key: 'lecture',
      label: 'Lecture group',
      render: (slot) => {
        const selectId = `pairing-${idOf(slot)}`;
        return (
          <div className="lecture-pairing-field">
            <label className="sr-only" htmlFor={selectId}>Lecture group for {slot.type} group {slot.groupNumber}</label>
            <select id={selectId} value={choiceFor(slot)} disabled={savingId != null} onChange={(event) => setChoices((current) => ({ ...current, [idOf(slot)]: event.target.value }))}>
              <option value="">Not paired</option>
              {lectures.map((lecture) => <option key={idOf(lecture)} value={lecture.groupNumber}>Lecture group {lecture.groupNumber} ({sessionsText(lecture)})</option>)}
            </select>
            {rowError?.slotId === idOf(slot) && <p className="form-error" role="alert">{rowError.message}</p>}
          </div>
        );
      },
    },
    {
      key: 'save',
      label: <span className="sr-only">Save</span>,
      render: (slot) => {
        const unchanged = choiceFor(slot) === (slot.lectureGroup == null ? '' : String(slot.lectureGroup));
        return (
          <button type="button" className="button button-quiet" disabled={unchanged || savingId != null} onClick={() => requestSave(slot)} aria-label={`Save pairing for ${slot.type} group ${slot.groupNumber}`}>
            <Save size={15} aria-hidden="true" />{savingId === idOf(slot) ? 'Saving...' : 'Save pairing'}
          </button>
        );
      },
    },
  ];

  return (
    <section className="page-stack" aria-label="Lecture pairing for an offering">
      <PageHeading
        eyebrow="Scheduling"
        title={offering ? `${code} ${offering.courseId?.name ?? ''} pairing` : 'Lecture pairing'}
        description="Pair each tutorial and lab group with the lecture group its students attend. A pairing that clashes can be saved, and the administrators are told to move a group."
        backTo={backTo}
        backLabel="Back to lecture pairing"
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {offering && (
          <>
            <section className="panel">
              <div className="panel-header"><h2>Weekly schedule</h2></div>
              {clashes.length > 0 && (
                <div className="notice notice-warning" role="alert">
                  <p><strong>{clashes.length === 1 ? 'One time conflict' : `${clashes.length} time conflicts`}.</strong> The administrators have been told about saved conflicts; they can move a group.</p>
                  <ul className="lecture-pairing-clashes">{clashes.map((clash) => <li key={`${clash.slotId}-${clash.day}`}>{clash.message}</li>)}</ul>
                </div>
              )}
              <WeeklyGrid boxes={offeringScheduleBoxes(slots, code, clashes)} caption={`Weekly schedule for ${code}`} />
            </section>
            <section className="panel">
              <div className="panel-header"><h2>Tutorial and lab groups</h2></div>
              {!lectures.length && <p className="notice notice-warning">This offering has no lecture groups yet. Ask the Administrator to add one.</p>}
              <DataTable columns={columns} rows={pairable} rowKey="_id" caption={`Tutorial and lab groups for ${code}`} emptyTitle="No tutorial or lab groups yet" emptyDescription="They appear once the Administrator adds them to this offering." />
            </section>
          </>
        )}
      </ResourceState>
      <ConfirmationDialog
        open={Boolean(warning)}
        title="Save a pairing with a time conflict?"
        confirmLabel="Save pairing"
        tone="primary"
        onCancel={() => setWarning(null)}
        onConfirm={async () => { await save(warning.slot, warning.lectureGroup); setWarning(null); }}
      >
        {warning && (
          <>
            <p>{warning.slot.type} group {warning.slot.groupNumber} meets at the same time as Lecture group {warning.lectureGroup}:</p>
            <ul className="lecture-pairing-clashes">{warning.clashes.map((clash) => <li key={clash.day}>{clash.message}</li>)}</ul>
            <p>If you save anyway, every administrator is notified in Diwan and by email so they can move one of the groups.</p>
          </>
        )}
      </ConfirmationDialog>
    </section>
  );
}
