import { useState } from 'react';
import { add, commit, save } from '../store.js';
import { DAYS, iso, MONTHS, parse, showDate, showTime, slotProblem, slotsOn, today } from '../rules.js';
import { ask, attempt, Avatar, Badge, Card, Crud, Empty, Icon, IconButton, Modal, Page, Tabs, toast, useMe } from '../ui.jsx';

export function Classes() {
    const { db, can } = useMe();
    return (
        <Crud
            title="Activity Class Management" one="Activity Class" table="activity classes" rows={db.classes} search={(r) => `${r.name} ${r.description}`}
            perms={{ add: 'add_activity_class', edit: 'edit_activity_class', del: 'delete_activity_class' }}
            cols={[
                { label: 'Name', show: (r) => <span className="title font-medium">{r.name}</span>, sort: (r) => r.name }, { label: 'Description', show: (r) => r.description || '-' }, { label: 'Duration (mins)', show: (r) => r.duration, sort: (r) => r.duration },
                { label: 'Weekly Slots', show: (r) => db.slots.filter((s) => s.classId === r.id && !s.date).length },
            ]}
            fields={[{ name: 'name', label: 'Name', required: true, minLength: 3 }, { name: 'duration', label: 'Duration (mins)', type: 'number', required: true, min: 1, max: 1440, whole: true }, { name: 'description', label: 'Description', type: 'textarea' }]}
            more={(r) => can('schedule_activity_class') && <IconButton icon="calendar" title="Schedule" to={`/activity-classes/${r.id}`} />}
            onSave={(v) => save('classes', v)}
            deleteText="Are you sure you want to delete this activity class? Its time slots are deleted as well."
            onDelete={(r) => commit((d) => {
                d.classes = d.classes.filter((c) => c.id !== r.id);
                const gone = d.slots.filter((s) => s.classId === r.id).map((s) => s.id);
                d.slots = d.slots.filter((s) => s.classId !== r.id);
                d.enrollments = d.enrollments.filter((e) => !gone.includes(e.slotId));
                d.plans.forEach((p) => (p.classIds = p.classIds.filter((id) => id !== r.id)));
                d.messages.forEach((m) => m.classId === r.id && (m.classId = null));
            })}
        />
    );
}

const addMinutes = (time, n) => {
    const [h, m] = time.split(':').map(Number);
    const total = Math.min(h * 60 + m + n, 23 * 60 + 59);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** Replaces the slots of one class for a weekday or a date, and keeps those that stay the same with their members. */
function putSlots(draft, classId, { day, date = '' }, rows) {
    const here = (s) => s.classId === classId && (date ? s.date === date : !s.date && s.day === day);
    const keep = rows.map((r) => r.id).filter(Boolean);
    const gone = draft.slots.filter((s) => here(s) && !keep.includes(s.id)).map((s) => s.id);
    draft.slots = draft.slots.filter((s) => !gone.includes(s.id));
    draft.enrollments = draft.enrollments.filter((e) => !gone.includes(e.slotId));
    rows.forEach(({ id, start, end, staffId }) => {
        const found = draft.slots.find((s) => s.id === id);
        if (found) Object.assign(found, { start, end, staffId });
        else add(draft, 'slots', { classId, day, date, start, end, staffId });
    });
}

function SlotEditor({ db, item, title, start, place, onClose, note }) {
    const [rows, setRows] = useState(start);
    const [error, setError] = useState(null);
    const staff = db.users.filter((u) => u.role === 'staff' && (u.active || rows.some((r) => r.staffId === u.id)));
    const put = (i, patch) => setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
    const more = () => {
        const from = rows.at(-1)?.end ?? '09:00';
        setRows([...rows, { start: from, end: addMinutes(from, item.duration), staffId: rows.at(-1)?.staffId ?? '' }]);
    };
    const saveIt = () => {
        const wrong = slotProblem(db, rows, { classId: item.id, ...place });
        if (wrong) return setError(wrong);
        if (attempt(() => commit((draft) => putSlots(draft, item.id, place, rows)), 'Schedule saved successfully.')) onClose();
    };
    return (
        <Modal title={title} onClose={onClose}>
            {note && <p className="muted mb-4 text-sm">{note}</p>}
            <div className="space-y-3">
                {rows.map((r, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2">
                        <input type="time" className="!w-32" aria-label="Start time" value={r.start} onChange={(e) => put(i, { start: e.target.value, ...(e.target.value && { end: addMinutes(e.target.value, item.duration) }) })} />
                        <span>-</span><input type="time" className="!w-32" aria-label="End time" value={r.end} onChange={(e) => put(i, { end: e.target.value })} />
                        <select className="!w-auto flex-1" aria-label="Instructor" value={r.staffId} onChange={(e) => put(i, { staffId: Number(e.target.value) || '' })}><option value="">Select Instructor</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
                        <button className="btn btn-plain" aria-label="Remove time slot" onClick={() => setRows(rows.filter((_, k) => k !== i))}><Icon name="close" /></button>
                    </div>
                ))}
                {!rows.length && <p className="muted text-sm">No time slots.</p>}
            </div>
            <button className="mt-3 text-sm font-medium text-blue-600" onClick={more}>+ Add Time Slot</button>
            {error && <p role="alert" className="mt-3 rounded-md bg-red-100 p-3 text-sm text-red-800">{error}</p>}
            <div className="mt-6 flex justify-end gap-2"><button className="btn btn-plain" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={saveIt}>Apply</button></div>
        </Modal>
    );
}

function Month({ children, first, setFirst }) {
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
    const weeks = Math.ceil((first.getDay() + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
    const dates = Array.from({ length: weeks * 7 }, (_, i) => iso(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
    const move = (n) => setFirst(new Date(first.getFullYear(), first.getMonth() + n, 1));
    return (
        <>
            <div className="mb-3 flex items-center justify-between">
                <button className="btn btn-plain" aria-label="Previous Month" onClick={() => move(-1)}><Icon name="left" /></button>
                <h3 className="title font-semibold">{MONTHS[first.getMonth()]} {first.getFullYear()}</h3>
                <button className="btn btn-plain" aria-label="Next Month" onClick={() => move(1)}><Icon name="right" /></button>
            </div>
            <div className="overflow-x-auto"><div className="grid min-w-[700px] grid-cols-7 border-l border-t border-gray-200 text-xs dark:border-gray-700">
                {DAYS.map((d) => <div key={d} className="border-b border-r border-gray-200 bg-gray-100 p-2 text-center font-semibold dark:border-gray-700 dark:bg-gray-700">{d.slice(0, 3)}</div>)}
                {dates.map((date) => (
                    <div key={date} className={`min-h-[92px] border-b border-r border-gray-200 p-1.5 dark:border-gray-700 ${parse(date).getMonth() === first.getMonth() ? '' : 'opacity-40'}`}>
                        <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${date === today() ? 'bg-blue-600 text-white' : ''}`}>{Number(date.slice(8))}</span>
                        {children(date)}
                    </div>
                ))}
            </div></div>
        </>
    );
}
const thisMonth = () => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
};

export function ClassSchedule({ id }) {
    const { db } = useMe();
    const [tab, setTab] = useState('Weekly Hours');
    const [open, setOpen] = useState(null);
    const [copy, setCopy] = useState(null);
    const [first, setFirst] = useState(thisMonth);
    const [newDate, setNewDate] = useState('');
    const item = db.classes.find((c) => c.id === id);
    if (!item) return <Page title="Activity class not found" back="/activity-classes" backText="Back to Activity Classes" />;
    const weekly = (day) => db.slots.filter((s) => s.classId === id && !s.date && s.day === day).sort((a, b) => a.start.localeCompare(b.start));
    const special = (date) => db.slots.filter((s) => s.classId === id && s.date === date).sort((a, b) => a.start.localeCompare(b.start));
    const dates = [...new Set(db.slots.filter((s) => s.classId === id && s.date >= today()).map((s) => s.date))].sort();
    const who = (s) => db.users.find((u) => u.id === s.staffId)?.name;
    const openDate = (date) => {
        if (!date || date < today()) return toast('Cannot modify schedules for past dates.', 'error');
        const own = special(date);
        return setOpen({ date, day: parse(date).getDay(), rows: own.length ? own : weekly(parse(date).getDay()).map(({ start, end, staffId }) => ({ start, end, staffId })) });
    };
    const reset = async (date) => (await ask({ text: 'Are you sure you want to reset this date to use weekly hours?', yes: 'Reset to weekly hours' })) && attempt(() => commit((d) => putSlots(d, id, { day: parse(date).getDay(), date }, [])), 'Successfully reset to weekly hours.');
    const copyTo = () => {
        const rows = weekly(copy.from).map(({ start, end, staffId }) => ({ start, end, staffId }));
        const bad = copy.to.map((day) => [day, slotProblem(db, rows, { classId: id, day })]).find(([, wrong]) => wrong);
        if (!copy.to.length) return toast('No days selected to copy to.', 'error');
        if (bad) return toast(`${DAYS[bad[0]]}: ${bad[1]}`, 'error');
        if (attempt(() => commit((d) => copy.to.forEach((day) => putSlots(d, id, { day }, rows))), `Time slots copied to ${copy.to.length} day(s).`)) setCopy(null);
    };
    return (
        <Page title={`Schedule: ${item.name}`} back="/activity-classes" backText="Back to Activity Classes">
            <Card>
                <Tabs tabs={['Weekly Hours', 'Date-specific Hours', 'Calendar View']} value={tab} onChange={setTab} />
                {tab === 'Weekly Hours' && (
                    <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                        {DAYS.map((name, day) => {
                            const slots = weekly(day);
                            return (
                                <li key={name} className="flex flex-wrap items-center gap-4 py-3 text-sm">
                                    <b className="title w-24">{name}</b>
                                    <span className="flex flex-1 flex-wrap gap-2">{slots.map((s) => <Badge key={s.id} color="blue">{showTime(s.start)} - {showTime(s.end)} · {who(s)}</Badge>)}{!slots.length && <span className="muted">No time slots</span>}</span>
                                    <span>{slots.length > 0 && <IconButton icon="copy" title={`Copy times from ${name}`} onClick={() => setCopy({ from: day, to: [] })} />}<IconButton icon="edit" title={`Edit ${name}`} onClick={() => setOpen({ day, rows: slots })} /></span>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {tab === 'Date-specific Hours' && (
                    <>
                        <p className="muted mb-4 text-sm">Override the hours for specific dates when they differ from the regular weekly hours.</p>
                        <div className="mb-5 flex flex-wrap gap-2"><input type="date" aria-label="Date" className="!w-auto" min={today()} value={newDate} onChange={(e) => setNewDate(e.target.value)} /><button className="btn btn-primary" disabled={!newDate} onClick={() => openDate(newDate)}>Add Date-specific Hours</button></div>
                        {dates.length ? dates.map((date) => <div key={date} className="flex flex-wrap items-center gap-4 border-t border-gray-200 py-3 text-sm dark:border-gray-700"><b className="title w-28">{showDate(date)}</b><span className="flex flex-1 flex-wrap gap-2">{special(date).map((s) => <Badge key={s.id} color="yellow">{showTime(s.start)} - {showTime(s.end)} · {who(s)}</Badge>)}</span><span><IconButton icon="edit" title={`Edit hours for ${showDate(date)}`} onClick={() => openDate(date)} /><IconButton icon="reset" title="Reset to weekly hours" onClick={() => reset(date)} /></span></div>) : <Empty>No date-specific hours set.</Empty>}
                    </>
                )}
                {tab === 'Calendar View' && (
                    <Month first={first} setFirst={setFirst}>
                        {(date) => <button className="block w-full space-y-1 text-left" title={`Edit hours for ${showDate(date)}`} onClick={() => openDate(date)}>{slotsOn(db, date, { classId: id }).map((s) => <span key={s.id} className={`block rounded px-1 ${s.date ? 'bg-yellow-100 text-yellow-800' : 'bg-blue-100 text-blue-800'}`}>{showTime(s.start)} {who(s)?.split(' ')[0]}</span>)}<span className="block text-blue-600">+</span></button>}
                    </Month>
                )}
            </Card>
            {open && <SlotEditor db={db} item={item} place={{ day: open.day, date: open.date }} start={open.rows} title={open.date ? `Hours for ${showDate(open.date)}` : `Time slots for ${DAYS[open.day]}`} note={open.date && 'To go back to the weekly hours, remove all slots.'} onClose={() => setOpen(null)} />}
            {copy && (
                <Modal title={`Copy times from ${DAYS[copy.from]}`} onClose={() => setCopy(null)} small>
                    <p className="muted mb-3 text-sm">This replaces the times of the days you choose.</p>
                    {DAYS.map((name, day) => day !== copy.from && <label key={name} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={copy.to.includes(day)} onChange={() => setCopy({ ...copy, to: copy.to.includes(day) ? copy.to.filter((d) => d !== day) : [...copy.to, day] })} />{name}</label>)}
                    <div className="mt-5 flex justify-end gap-2"><button className="btn btn-plain" onClick={() => setCopy(null)}>Cancel</button><button className="btn btn-primary" onClick={copyTo}>Copy Times</button></div>
                </Modal>
            )}
        </Page>
    );
}

export function StaffSchedule() {
    const { db } = useMe();
    const staff = db.users.filter((u) => u.role === 'staff');
    const [q, setQ] = useState('');
    const [id, setId] = useState(null);
    const [first, setFirst] = useState(thisMonth);
    const [day, setDay] = useState(null);
    const user = staff.find((u) => u.id === id);
    const name = (s) => db.classes.find((c) => c.id === s.classId)?.name;
    const list = (date) => slotsOn(db, date, { staffId: id });
    return (
        <Page title="Staff Schedule">
            <Card>
                <label className="block text-sm font-medium">Filter by Staff<input type="search" className="mt-1" placeholder="Search Staff..." value={q} onChange={(e) => setQ(e.target.value)} /></label>
                <div className="my-4 flex flex-wrap gap-2">
                    {staff.filter((u) => u.name.toLowerCase().includes(q.trim().toLowerCase())).map((u) => <button key={u.id} aria-pressed={u.id === id} onClick={() => setId(u.id)} className={`btn ${u.id === id ? 'btn-primary' : 'btn-plain'}`}><Avatar user={u} size={24} />{u.name}</button>)}
                </div>
                {user ? (
                    <Month first={first} setFirst={setFirst}>
                        {(date) => {
                            const slots = list(date);
                            return slots.length > 0 && <button className="block w-full space-y-1 text-left" onClick={() => setDay(date)}>{slots.slice(0, 2).map((s) => <span key={s.id} className={`block rounded px-1 ${s.date ? 'bg-yellow-100 text-yellow-800' : 'bg-blue-100 text-blue-800'}`}>{showTime(s.start)} {name(s)}</span>)}{slots.length > 2 && <span className="muted">+{slots.length - 2} more items</span>}</button>;
                        }}
                    </Month>
                ) : <Empty>Select a staff member to view their schedule</Empty>}
            </Card>
            {day && <Modal title={`${user.name}, ${showDate(day)}`} onClose={() => setDay(null)} small><ul className="space-y-2 text-sm">{list(day).map((s) => <li key={s.id} className="flex justify-between gap-2"><b className="title">{name(s)}</b><span>{showTime(s.start)} - {showTime(s.end)}</span><Badge color={s.date ? 'yellow' : 'blue'}>{s.date ? 'Date Specific' : 'Weekly'}</Badge></li>)}</ul></Modal>}
        </Page>
    );
}
