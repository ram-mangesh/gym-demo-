import { useState } from 'react';
import { assignPlan, cancelRenewal } from '../actions.js';
import { commit, remove, save } from '../store.js';
import { addDays, currentMembership, DAYS, frequency, invoiceMembership, membershipsOf, MONTHS, parse, showDate, showTime, statusOf, today, upcomingMembership } from '../rules.js';
import { ask, askDelete, attempt, Avatar, Badge, Card, download, Empty, Facts, Form, go, Icon, Link, Modal, Page, QrCode, readFile, shrink, Tabs, toast, useMe } from '../ui.jsx';
import { qrPng } from '../qr.js';
import { LineChart } from '../charts.jsx';
import { planFields, slotClash, SlotPicker } from './Members.jsx';

const TABS = ['Personal Details', 'Membership Details', 'Activity Classes', 'Body Measurements', 'Documents'];

export default function MemberView({ id }) {
    const { db, can } = useMe();
    const [tab, setTab] = useState(TABS[0]);
    const user = db.users.find((u) => u.id === id && u.role === 'member');
    if (!user) return <Page title="Member not found" back="/members" backText="Back to Members" />;
    const props = { db, user, edit: can('edit_member') };
    return (
        <Page title={user.name} back="/members" backText="Back to Members" actions={can('edit_member') && <Link to={`/members/${id}/edit`} className="btn btn-plain"><Icon name="edit" />Edit</Link>}>
            <Card>
                <Tabs tabs={TABS} value={tab} onChange={setTab} />
                {tab === TABS[0] && <PersonDetails {...props} />}
                {tab === TABS[1] && <Membership {...props} />}
                {tab === TABS[2] && <MemberClasses {...props} />}
                {tab === TABS[3] && <Body {...props} />}
                {tab === TABS[4] && <Documents {...props} types={['ID Proof', 'Medical Report', 'Membership Form', 'Other']} />}
            </Card>
        </Page>
    );
}

export function PersonDetails({ user, extra = [] }) {
    const since = parse(user.createdAt);
    return (
        <div className="space-y-6">
            <div className="flex items-center gap-4"><Avatar user={user} size={76} /><div><h2 className="title text-lg font-semibold">Personal Information</h2><p className="muted text-sm">{user.role === 'staff' ? 'Staff' : 'Member'} since {MONTHS[since.getMonth()]} {since.getFullYear()}</p></div></div>
            <div className="rounded-lg border border-gray-200 p-5 dark:border-gray-700">
                <Facts rows={[['Full Name', user.name], ['Address', user.address], ['Email Address', user.email], ['City', user.city], ['Phone Number', user.phone], ['State', user.state], ['Date of Birth', user.dob], ['Emergency Contact Name', user.emergencyName], ['Gender', user.gender && user.gender[0].toUpperCase() + user.gender.slice(1)], ['Emergency Contact Phone', user.emergencyPhone], ...extra]} />
            </div>
            {user.role !== 'admin' && (
                <div className="flex flex-wrap items-center gap-8 rounded-lg border border-gray-200 p-5 dark:border-gray-700">
                    <div><h3 className="title mb-2 font-semibold">QR Code</h3><QrCode text={user.code} /></div>
                    <div className="max-w-sm text-sm">
                        <p className="muted">Scan Instructions</p><p className="mt-1">Present this QR code to the scanner to record your attendance.</p><p className="muted mt-2">Code: {user.code}</p>
                        <button className="btn btn-plain mt-4" onClick={async () => download(`qr-${user.name.replace(/\W+/g, '-').toLowerCase()}.png`, await qrPng(user.code), 'image/png')}><Icon name="download" />Download</button>
                    </div>
                </div>
            )}
        </div>
    );
}

function Membership({ db, user, edit }) {
    const [open, setOpen] = useState(null);
    const now = currentMembership(db, user.id);
    const next = upcomingMembership(db, user.id);
    const running = now && statusOf(now) === 'active';
    const plan = db.plans.find((p) => p.id === now?.planId);
    const invoice = db.invoices.find((i) => i.userMembershipId === now?.id);
    const past = membershipsOf(db, user.id).filter((um) => um.id !== now?.id && um.id !== next?.id);
    const change = (patch, done) => attempt(() => save('userMemberships', { id: now.id, ...patch }), done);

    const start = () => {
        if (open === 'edit') return { ...now };
        const from = running ? addDays(now.end, 1) : today();
        if (open === 'renew') return { planId: now.planId, frequencyId: now.frequencyId, start: from, end: frequency(now.frequencyId).end(from), auto: now.auto };
        return { start: from, auto: false };
    };
    const saveIt = (v) => {
        if (v.end <= v.start) return { end: 'The end date must be after the start date.' };
        if (v.end < today()) return { end: 'Cannot create an expired membership. The end date must be in the future.' };
        if (open !== 'edit' && running && v.start <= now.end) return { start: 'The start date must be after the last membership expiry date.' };
        if (open === 'edit' && next && v.end >= next.start) return { end: `The next membership starts on ${showDate(next.start)}.` };
        const ok = open === 'edit'
            ? change({ start: v.start, end: v.end, auto: v.auto }, 'Membership updated successfully.')
            : attempt(() => commit((draft) => {
                if (now) draft.userMemberships.find((um) => um.id === now.id).auto = false;
                // The classes go on when the plan stays the same.
                const slotIds = now?.planId === Number(v.planId) ? draft.enrollments.filter((e) => e.userMembershipId === now.id).map((e) => e.slotId) : [];
                return assignPlan(draft, { ...v, userId: user.id, planId: Number(v.planId), frequencyId: Number(v.frequencyId), slotIds, renewedFrom: open === 'renew' ? now.id : null, invoice: true });
            }), open === 'renew' ? 'Membership renewed successfully' : 'New membership assigned successfully');
        if (ok) setOpen(null);
        return {};
    };
    return (
        <div className="space-y-6">
            <div className="flex flex-wrap gap-2">
                {edit && running && <button className="btn btn-plain" onClick={() => setOpen('edit')}>Edit Dates</button>}
                {edit && now && !next && !(running && now.auto) && statusOf(now) !== 'upcoming' && <button className="btn btn-primary" onClick={() => setOpen('renew')}>Renew</button>}
                {edit && !next && <button className="btn btn-primary" onClick={() => setOpen('assign')}>Assign New Membership</button>}
                {edit && running && now.auto && <button className="btn btn-danger" onClick={async () => (await ask({ text: 'Are you sure you want to stop auto-renewal for this membership?', yes: 'Yes, stop it!', danger: true })) && change({ auto: false }, 'Auto-renewal has been disabled successfully')}>Stop Auto Renewal</button>}
                {edit && running && !invoice && <button className="btn btn-plain" onClick={() => { const made = attempt(() => commit((draft) => invoiceMembership(draft, now))); if (made) go(`/invoices/${made.id}`); }}>Generate Invoice</button>}
                {invoice && <Link to={`/invoices/${invoice.id}`} className="btn btn-plain">View Invoice</Link>}
            </div>
            {now ? (
                <div className="rounded-lg border border-gray-200 p-5 dark:border-gray-700">
                    <div className="mb-4 flex items-center gap-3"><h3 className="title text-lg font-semibold">{plan?.name}</h3><Badge status={statusOf(now)} /></div>
                    <Facts rows={[['Frequency', frequency(now.frequencyId).name], ['Membership Dates', `${showDate(now.start)} - ${showDate(now.end)}`], ['Auto Renew', now.auto ? `Enabled (${showDate(addDays(now.end, 1))})` : 'Disabled'], ['Services', db.services.filter((s) => plan?.serviceIds.includes(s.id)).map((s) => s.name).join(', ')], ['Activity Classes', db.classes.filter((c) => plan?.classIds.includes(c.id)).map((c) => c.name).join(', ')]]} />
                </div>
            ) : <Empty>No active membership found.</Empty>}
            {next && next.id !== now?.id && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-blue-50 p-4 text-sm dark:bg-blue-900">
                    <span>{db.plans.find((p) => p.id === next.planId)?.name} starts on {showDate(next.start)} and ends on {showDate(next.end)}.</span>
                    {edit && <button className="btn btn-danger" onClick={() => askDelete('Are you sure you want to remove this upcoming membership?', () => cancelRenewal(next.id), 'Upcoming membership removed successfully')}>Cancel Renewal</button>}
                </div>
            )}
            <div>
                <h3 className="title mb-3 font-semibold">Membership History</h3>
                {past.length ? (
                    <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 text-sm dark:divide-gray-700 dark:border-gray-700">
                        {past.map((um) => <li key={um.id} className="flex flex-wrap items-center justify-between gap-2 p-3"><span>{db.plans.find((p) => p.id === um.planId)?.name} · {frequency(um.frequencyId).name}</span><span className="muted">{showDate(um.start)} - {showDate(um.end)}</span><Badge status={statusOf(um)} /></li>)}
                    </ul>
                ) : <p className="muted text-sm">No historical memberships found.</p>}
            </div>
            {open && (
                <Modal title={{ edit: 'Edit Membership Dates', renew: 'Renew Membership', assign: 'Assign New Membership' }[open]} onClose={() => setOpen(null)}>
                    <Form fields={(v) => planFields(db)(v).filter((f) => open !== 'edit' || !['planId', 'frequencyId'].includes(f.name))} start={start()} onCancel={() => setOpen(null)} onSave={saveIt} />
                    {open !== 'edit' && <p className="muted mt-3 text-xs">An invoice is made at the same time.</p>}
                </Modal>
            )}
        </div>
    );
}

function MemberClasses({ db, user, edit }) {
    const [picked, setPicked] = useState(null);
    const um = currentMembership(db, user.id);
    const plan = db.plans.find((p) => p.id === um?.planId);
    if (!um || !['active', 'upcoming'].includes(statusOf(um))) return <Empty>Please assign a membership to view the activity class schedule.</Empty>;
    const mine = db.enrollments.filter((e) => e.userMembershipId === um.id).map((e) => e.slotId);
    const saveIt = () => {
        if (slotClash(db, picked)) return toast('Two of the chosen class times overlap.', 'error');
        const ok = attempt(() => commit((draft) => {
            draft.enrollments = draft.enrollments.filter((e) => e.userMembershipId !== um.id);
            let id = draft.enrollments.reduce((max, e) => Math.max(max, e.id), 0);
            picked.forEach((slotId) => draft.enrollments.push({ id: ++id, userId: user.id, userMembershipId: um.id, slotId }));
        }), 'Schedule updated successfully.');
        if (ok) setPicked(null);
    };
    return (
        <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><p className="muted text-sm">View and manage the weekly class schedule</p>{edit && <button className="btn btn-primary" onClick={() => setPicked(mine)}>Edit Schedule</button>}</div>
            <div className="grid gap-4 md:grid-cols-2">
                {db.classes.filter((c) => plan.classIds.includes(c.id)).map((c) => {
                    const slots = db.slots.filter((s) => s.classId === c.id && mine.includes(s.id));
                    return (
                        <div key={c.id} className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                            <h3 className="title font-semibold">{c.name} <span className="muted text-xs font-normal">{c.duration} min</span></h3>
                            {slots.length ? <ul className="mt-2 space-y-1 text-sm">{slots.map((s) => <li key={s.id}>{DAYS[s.day]}, {showTime(s.start)} - {showTime(s.end)} · {db.users.find((u) => u.id === s.staffId)?.name}</li>)}</ul> : <p className="muted mt-2 text-sm">Not scheduled</p>}
                        </div>
                    );
                })}
            </div>
            {picked && (
                <Modal title={`Schedule for ${user.name}`} onClose={() => setPicked(null)} wide>
                    <SlotPicker db={db} classIds={plan.classIds} value={picked} onChange={setPicked} />
                    <div className="mt-6 flex justify-end gap-2"><button className="btn btn-plain" onClick={() => setPicked(null)}>Cancel</button><button className="btn btn-primary" onClick={saveIt}>Save Changes</button></div>
                </Modal>
            )}
        </>
    );
}

const PERIODS = [['W', 7], ['M', 31], ['6M', 183], ['Y', 366]];
function Body({ db, user, edit }) {
    const [open, setOpen] = useState(null);
    const [metricId, setMetricId] = useState(1);
    const [days, setDays] = useState(183);
    const metrics = [...db.metrics].sort((a, b) => a.order - b.order);
    const metric = metrics.find((m) => m.id === metricId) ?? metrics[0];
    const all = db.measurements.filter((m) => m.userId === user.id).sort((a, b) => a.date.localeCompare(b.date));
    const target = db.targets.find((one) => one.userId === user.id);
    const series = (id) => all.filter((m) => m.values[id] != null).map((m) => ({ x: m.date, y: m.values[id] }));
    const shown = metric ? series(metric.id).filter((p) => p.x >= addDays(today(), -days)) : [];
    const photos = db.photos.filter((p) => p.userId === user.id).sort((a, b) => b.date.localeCompare(a.date));
    const fields = metrics.map((m) => ({ name: `m${m.id}`, label: `${m.name}${m.unit ? ` (${m.unit})` : ''}`, type: 'number', min: 0, max: 1000 }));
    const valuesOf = (v) => Object.fromEntries(metrics.filter((m) => v[`m${m.id}`] !== '' && v[`m${m.id}`] != null).map((m) => [m.id, v[`m${m.id}`]]));
    const saveMeasures = (v) => {
        const values = valuesOf(v);
        if (!Object.keys(values).length) return { form: 'Enter at least one value.' };
        if (v.date > today()) return { date: 'The date cannot be in the future.' };
        const same = all.find((m) => m.date === v.date);
        if (attempt(() => save('measurements', { id: same?.id, userId: user.id, date: v.date, notes: v.notes || same?.notes || '', values: { ...same?.values, ...values } }), 'Body Measurements added successfully.')) setOpen(null);
        return {};
    };
    const addPhotos = async (e) => {
        const files = [...e.target.files];
        e.target.value = '';
        try {
            const sources = await Promise.all(files.map((file) => shrink(file, 600)));
            sources.forEach((src) => save('photos', { userId: user.id, date: today(), src }));
            if (sources.length) toast('Photo(s) uploaded successfully.');
        } catch (error) {
            toast(error.message, 'error');
        }
    };
    return (
        <div className="space-y-6">
            {edit && <div className="flex flex-wrap gap-2"><button className="btn btn-primary" onClick={() => setOpen('add')}>Add Body Metric</button><button className="btn btn-plain" onClick={() => setOpen('target')}>Set Targets</button></div>}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                {metrics.map((m) => {
                    const points = series(m.id);
                    const [before, last] = [points.at(-2), points.at(-1)];
                    const goal = target?.values[m.id];
                    const diff = before && Math.round((last.y - before.y) * 10) / 10;
                    return (
                        <button key={m.id} aria-pressed={metric.id === m.id} onClick={() => setMetricId(m.id)} className={`rounded-lg border p-3 text-left ${metric.id === m.id ? 'border-indigo-500' : 'border-gray-200 dark:border-gray-700'}`}>
                            <span className="muted block text-xs">{m.name}</span>
                            <span className="title text-lg font-bold">{last ? `${Math.round(last.y * 10) / 10} ${m.unit}` : '-'}</span>
                            <span className="muted block text-xs">{last ? diff ? `${diff > 0 ? '+' : ''}${diff} since ${showDate(before.x)}` : showDate(last.x) : 'Not added'}</span>
                            {goal != null && <span className="block text-xs text-indigo-600 dark:text-indigo-300">Target: {goal} {m.unit}</span>}
                        </button>
                    );
                })}
            </div>
            {metric && (
                <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="title font-semibold">{metric.name} {metric.unit && `(${metric.unit})`}</h3><span className="flex gap-1">{PERIODS.map(([name, n]) => <button key={name} aria-pressed={days === n} className={`btn !px-3 !py-1 ${days === n ? 'btn-primary' : 'btn-plain'}`} onClick={() => setDays(n)}>{name}</button>)}</span></div>
                    {shown.length ? <LineChart points={shown} unit={metric.unit} target={target?.values[metric.id]} /> : <Empty>No measurements in selected period</Empty>}
                </div>
            )}
            {all.length > 0 && (
                <details className="text-sm"><summary className="cursor-pointer font-medium">All entries ({all.length})</summary>
                    <ul className="mt-2 divide-y divide-gray-200 dark:divide-gray-700">{[...all].reverse().map((m) => <li key={m.id} className="flex items-center justify-between gap-3 py-2"><span><b>{showDate(m.date)}</b> {metrics.filter((one) => m.values[one.id] != null).map((one) => `${one.name} ${Math.round(m.values[one.id] * 10) / 10}${one.unit}`).join(', ')}{m.notes && ` · ${m.notes}`}</span>{edit && <button className="text-red-600" onClick={() => askDelete('Are you sure you want to delete this entry?', () => remove('measurements', m.id), 'Entry deleted successfully.')}>Delete</button>}</li>)}</ul>
                </details>
            )}
            <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="title font-semibold">Progress Photos</h3>{edit && <label className="btn btn-plain cursor-pointer">Add Photos<input type="file" accept="image/*" multiple className="sr-only" onChange={addPhotos} /></label>}</div>
                {photos.length ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{photos.map((p) => <figure key={p.id} className="relative"><button className="w-full" onClick={() => setOpen(p)}><img src={p.src} alt={`Progress on ${showDate(p.date)}`} className="aspect-square w-full rounded-lg object-cover" /></button><figcaption className="muted mt-1 flex justify-between text-xs">{showDate(p.date)}{edit && <button className="text-red-600" onClick={() => askDelete('Are you sure you want to delete this photo?', () => remove('photos', p.id), 'Photo deleted successfully.')}>Delete</button>}</figcaption></figure>)}</div>
                ) : <Empty>No progress photos yet</Empty>}
            </div>
            {open === 'add' && <Modal title="Add Body Measurements" onClose={() => setOpen(null)}><Form start={{ date: today() }} fields={[{ name: 'date', label: 'Date', type: 'date', required: true, max: today() }, ...fields, { name: 'notes', label: 'Notes', type: 'textarea' }]} onCancel={() => setOpen(null)} onSave={saveMeasures} /></Modal>}
            {open === 'target' && <Modal title="Set Target Values" onClose={() => setOpen(null)}><Form start={Object.fromEntries(Object.entries(target?.values ?? {}).map(([k, v]) => [`m${k}`, v]))} fields={fields} submit="Save Targets" onCancel={() => setOpen(null)} onSave={(v) => { if (attempt(() => save('targets', { id: target?.id, userId: user.id, values: valuesOf(v) }), 'Target values saved successfully.')) setOpen(null); return {}; }} /></Modal>}
            {open?.src && <Modal title={showDate(open.date)} onClose={() => setOpen(null)}><img src={open.src} alt="" className="mx-auto max-h-[70vh] rounded-lg" /></Modal>}
        </div>
    );
}

const MAX_FILE = 500 * 1024;
export function Documents({ db, user, types, edit }) {
    const [open, setOpen] = useState(false);
    const [file, setFile] = useState(null);
    const docs = db.documents.filter((d) => d.userId === user.id);
    const saveIt = (v) => {
        if (!file) return { form: 'Choose a file.' };
        if (file.size > MAX_FILE) return { form: 'The demo keeps files in your browser, so a file can have up to 500 KB.' };
        readFile(file).then((data) => {
            if (attempt(() => save('documents', { userId: user.id, type: v.type, name: v.name, file: file.name, size: file.size, date: today(), data }), 'Document uploaded successfully.')) setOpen(false);
        }, (error) => toast(error.message, 'error'));
        return {};
    };
    const fetchFile = async (d) => download(d.file, await (await fetch(d.data)).blob());
    return (
        <>
            <div className="mb-4 flex items-center justify-between"><h3 className="title font-semibold">Documents</h3>{edit && <button className="btn btn-primary" onClick={() => (setFile(null), setOpen(true))}>Upload Document</button>}</div>
            {docs.length ? (
                <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 text-sm dark:divide-gray-700 dark:border-gray-700">
                    {docs.map((d) => <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-3"><span><b className="title block">{d.name}</b><span className="muted text-xs">{d.type} · {d.file} · {Math.ceil(d.size / 1024)} KB · {showDate(d.date)}</span></span><span className="flex gap-2"><button className="btn btn-plain" onClick={() => fetchFile(d)}>Download</button>{edit && <button className="btn btn-plain text-red-600" onClick={() => askDelete('Are you sure you want to delete this document?', () => remove('documents', d.id), 'Document deleted successfully.')}>Delete</button>}</span></li>)}
                </ul>
            ) : <Empty>No documents uploaded</Empty>}
            {open && (
                <Modal title="Upload Document" onClose={() => setOpen(false)}>
                    <Form fields={[{ name: 'type', label: 'Document Type', type: 'select', required: true, options: types.map((t) => [t, t]) }, { name: 'name', label: 'Document Name', required: true }]} submit="Upload" onCancel={() => setOpen(false)} onSave={saveIt}>
                        {() => <label className="mt-4 block text-sm font-medium">File *<input type="file" className="mt-1 block w-full text-sm" onChange={(e) => setFile(e.target.files[0] ?? null)} /></label>}
                    </Form>
                </Modal>
            )}
        </>
    );
}
