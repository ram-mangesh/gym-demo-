import { useEffect, useRef, useState } from 'react';
import { add, commit, remove, save } from '../store.js';
import { checkIn, currentMembership, dueOn, findByCode, money, now, showDate, showDateTime, showTime, statusOf, today } from '../rules.js';
import { askDelete, attempt, Avatar, Badge, Card, download, Empty, Form, go, Icon, IconButton, Link, Modal, Page, Person, QrCode, Table, toast, useMe } from '../ui.jsx';
import { qrPng } from '../qr.js';
import { qrPdf } from '../pdf.js';

const TITLE = { member: 'Members Attendance', staff: 'Staff Attendance' };
const base = (kind) => `/attendance/${kind === 'member' ? 'members' : 'staff'}`;

export function AttendanceList({ kind }) {
    const { db, can } = useMe();
    const user = (r) => db.users.find((u) => u.id === r.userId);
    const checkOut = (r) => attempt(() => save('attendance', { id: r.id, out: now() }), `${user(r).name} checked out.`);
    return (
        <Page title={TITLE[kind]} actions={<>{can('scan_qr_code') && <Link to="/attendance/scan" className="btn btn-plain"><Icon name="qr" />Scan</Link>}{can(`add_${kind}_attendance`) && <Link to={`${base(kind)}/create`} className="btn btn-primary">Add Attendance</Link>}</>}>
            <Table
                rows={db.attendance.filter((a) => user(a)?.role === kind)} search={(r) => `${user(r).name} ${user(r).email}`} empty="No attendance records found." start={{ col: 1, desc: true }}
                filters={[{ label: 'All Methods', options: [['scanner', 'Scanner'], ['manual', 'Manual']], test: (r, v) => r.method === v }, { label: 'Check In From', type: 'date', test: (r, v) => r.in.slice(0, 10) >= v }, { label: 'Check In To', type: 'date', test: (r, v) => r.in.slice(0, 10) <= v }]}
                cols={[
                    { label: 'Name', show: (r) => <Person user={user(r)} to={can(`view_${kind === 'member' ? 'members' : 'staff'}`) ? `/${kind === 'member' ? 'members' : 'staff'}/${r.userId}` : null} />, sort: (r) => user(r).name },
                    { label: 'Check In', show: (r) => showDateTime(r.in), sort: (r) => r.in },
                    { label: 'Check Out', show: (r) => (r.out ? showDateTime(r.out) : r.in.startsWith(today()) && can(`edit_${kind}_attendance`) ? <button className="font-medium text-blue-600" onClick={() => checkOut(r)}>Check out now</button> : '-') },
                    { label: 'Method', show: (r) => <Badge color={r.method === 'scanner' ? 'blue' : 'gray'}>{r.method === 'scanner' ? 'Scanner' : 'Manual'}</Badge> }, { label: 'Notes', show: (r) => r.notes || '-' },
                ]}
                actions={(r) => <>{can(`edit_${kind}_attendance`) && <IconButton icon="edit" title="Edit Attendance" to={`${base(kind)}/${r.id}/edit`} />}{can(`delete_${kind}_attendance`) && <IconButton icon="trash" title="Delete Attendance" danger onClick={() => askDelete('Are you sure you want to delete this attendance entry?', () => remove('attendance', r.id), 'Attendance deleted successfully.')} />}</>}
            />
        </Page>
    );
}

export function AttendanceForm({ kind, id }) {
    const { db } = useMe();
    const old = db.attendance.find((a) => a.id === id);
    if (id && !old) return <Page title="Attendance not found" back={base(kind)} />;
    const people = db.users.filter((u) => u.role === kind);
    const check = (v) => (v.in > now() ? { in: 'The check in cannot be in the future.' } : v.out && v.out <= v.in ? { out: 'The check out must be after the check in.' } : {});
    return (
        <Page title={`${old ? 'Edit' : 'Add'} Attendance`} back={base(kind)}>
            <Card title={old && people.find((u) => u.id === old.userId)?.name}>
                <Form
                    start={old ?? { userIds: [], in: now(), out: '', notes: '' }} check={check} submit={old ? 'Update' : 'Save'} onCancel={() => go(base(kind))}
                    fields={[...(old ? [] : [{ name: 'userIds', label: kind === 'member' ? 'Select Members' : 'Select Staff', type: 'checks', required: true, options: people.map((u) => [u.id, u.name]) }]), { name: 'in', label: 'Check In Date & Time', type: 'datetime-local', required: true }, { name: 'out', label: 'Check Out Date & Time', type: 'datetime-local' }, { name: 'notes', label: 'Notes', type: 'textarea', placeholder: 'Add any additional notes here...' }]}
                    onSave={({ userIds, ...v }) => {
                        const ok = attempt(() => (old ? save('attendance', v) : commit((d) => userIds.forEach((userId) => add(d, 'attendance', { ...v, userId, method: 'manual' })))), `Attendance ${old ? 'updated' : 'created'} successfully.`);
                        if (ok) go(base(kind));
                        return {};
                    }}
                />
            </Card>
        </Page>
    );
}

export function QrCodes() {
    const { db, can } = useMe();
    const [open, setOpen] = useState(null);
    const [found, setFound] = useState([]);
    const file = async (u) => download(`qr-${u.name.replace(/\W+/g, '-').toLowerCase()}.png`, await qrPng(u.code), 'image/png');
    return (
        <Page title="QR Codes" actions={can('download_qr_code') && <button className="btn btn-primary" disabled={!found.length} onClick={() => download('qr-codes.pdf', qrPdf(db, found), 'application/pdf')}>Export PDF ({found.length})</button>}>
            <Table
                rows={db.users.filter((u) => u.role !== 'admin')} search={(r) => `${r.name} ${r.email} ${r.code}`} empty="No QR codes found" onRows={setFound}
                filters={[{ label: 'Members and Staff', options: [['member', 'Members'], ['staff', 'Staff']], test: (r, v) => r.role === v }, { label: 'Date From', type: 'date', test: (r, v) => r.createdAt >= v }, { label: 'Date To', type: 'date', test: (r, v) => r.createdAt <= v }]}
                cols={[{ label: 'QR Code', show: (r) => <button title="View QR Code" onClick={() => setOpen(r)}><QrCode text={r.code} size={64} /></button> }, { label: 'Name', show: (r) => <Person user={r} />, sort: (r) => r.name }, { label: 'Role', show: (r) => <Badge color={r.role === 'staff' ? 'yellow' : 'blue'}>{r.role === 'staff' ? 'Staff' : 'Member'}</Badge> }, { label: 'Code', show: (r) => r.code }, { label: 'Created At', show: (r) => showDate(r.createdAt), sort: (r) => r.createdAt }]}
                actions={(r) => <><IconButton icon="eye" title="View QR Code" onClick={() => setOpen(r)} />{can('download_qr_code') && <IconButton icon="download" title="Download" onClick={() => file(r)} />}</>}
            />
            {open && <Modal title={open.name} onClose={() => setOpen(null)} small><div className="text-center"><span className="inline-block"><QrCode text={open.code} size={260} /></span><p className="muted my-3 text-sm">{open.code}</p>{can('download_qr_code') && <button className="btn btn-primary" onClick={() => file(open)}>Download</button>}</div></Modal>}
        </Page>
    );
}

let library;
/** The camera reader is large, so it is fetched only on this page. */
const loadReader = () =>
    (library ??= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './html5-qrcode.min.js';
        script.onload = () => resolve(window.Html5Qrcode);
        script.onerror = () => {
            library = null;
            reject(new Error('The scanner failed to load.'));
        };
        document.head.append(script);
    }));

export function Scanner() {
    const { db } = useMe();
    const [on, setOn] = useState(false);
    const [q, setQ] = useState('');
    const [result, setResult] = useState(null);
    const reader = useRef(null);
    const last = useRef({});
    const alive = useRef(true);

    const record = (user, method) => {
        const out = attempt(() => commit((draft) => checkIn(draft, user, method)));
        if (out) setResult({ ...out, userId: user.id });
        setQ('');
    };
    // The camera reads the same code many times a second.
    const read = (text) => {
        if (last.current.text === text && Date.now() - last.current.at < 4000) return;
        last.current = { text, at: Date.now() };
        const user = findByCode(current.current, text);
        if (user) record(user, 'scanner');
        else setResult({ status: 'error', title: 'Invalid QR Code', message: 'No member or staff found for this QR code in this gym.' });
    };
    const current = useRef(db);
    current.current = db;

    const stop = async () => {
        const active = reader.current;
        reader.current = null;
        setOn(false);
        await active?.stop().catch(() => {});
    };
    const start = async () => {
        try {
            const Reader = await loadReader();
            const active = new Reader('qr-reader');
            await active.start({ facingMode: 'environment' }, { fps: 10, qrbox: (w, h) => ({ width: Math.floor(Math.min(w, h) * 0.72), height: Math.floor(Math.min(w, h) * 0.72) }) }, read, () => {});
            // The page may have been left while the camera was starting.
            if (!alive.current) return active.stop();
            reader.current = active;
            setOn(true);
        } catch (error) {
            toast(`The camera cannot start. Allow it, or search for the person instead. (${error?.message ?? error})`, 'error');
        }
    };
    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
            reader.current?.stop().catch(() => {});
        };
    }, []);
    const readPicture = async (e) => {
        const [file] = e.target.files;
        e.target.value = '';
        if (!file) return;
        try {
            const Reader = await loadReader();
            last.current = {};
            read(await new Reader('qr-file').scanFile(file, false));
        } catch {
            setResult({ status: 'error', title: 'No QR Code', message: 'No QR code was found in this picture.' });
        }
    };

    const words = q.trim().toLowerCase();
    const matches = words.length < 2 ? [] : db.users.filter((u) => u.role !== 'admin' && `${u.name} ${u.email} ${u.phone} ${u.code}`.toLowerCase().includes(words)).slice(0, 5);
    const role = (a) => db.users.find((u) => u.id === a.userId)?.role;
    const visits = db.attendance.filter((a) => a.in.startsWith(today())).sort((a, b) => b.in.localeCompare(a.in) || b.id - a.id);
    const user = db.users.find((u) => u.id === result?.userId);
    const um = user?.role === 'member' && currentMembership(db, user.id);
    const due = user ? db.invoices.filter((i) => i.userId === user.id).reduce((sum, i) => sum + dueOn(db, i), 0) : 0;
    const look = { success: 'bg-green-100 text-green-900', warning: 'bg-yellow-100 text-yellow-900', error: 'bg-red-100 text-red-900' };
    return (
        <Page title="Scan QR Code" note="Keep this page open and scan member QR codes continuously." actions={<Link to="/attendance/qr-codes" className="btn btn-plain">QR Codes</Link>}>
            <div className="mb-5 grid gap-4 sm:grid-cols-3">{[['Check-ins Today', visits.length], ['Members Today', visits.filter((a) => role(a) === 'member').length], ['Staff Today', visits.filter((a) => role(a) === 'staff').length]].map(([name, n]) => <div key={name} className="card p-4"><span className="muted text-sm">{name}</span><b className="title block text-2xl">{n}</b></div>)}</div>
            <div className="grid items-start gap-5 lg:grid-cols-2">
                <Card title="Camera" action={<span className="flex gap-2"><label className="btn btn-plain cursor-pointer">Read a Picture<input type="file" accept="image/*" className="sr-only" onChange={readPicture} /></label>{on ? <button className="btn btn-danger" onClick={stop}>Stop</button> : <button className="btn btn-primary" onClick={start}>Start Camera</button>}</span>}>
                    <div className="relative min-h-[260px] overflow-hidden rounded-lg bg-gray-900"><div id="qr-reader" />{!on && <p className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-gray-300"><Icon name="qr" size={40} />Allow camera access, then show the QR code inside the frame.</p>}</div>
                    <div id="qr-file" className="hidden" />
                </Card>
                <div className="space-y-5">
                    {result && (
                        <div role="status" className={`rounded-lg p-5 ${look[result.status]}`}>
                            <div className="flex items-start justify-between"><b className="text-lg">{result.title}</b><button aria-label="Clear" onClick={() => setResult(null)}><Icon name="close" /></button></div>
                            <p className="text-sm">{result.message}</p>
                            {user && <div className="mt-4 flex items-center gap-4"><Avatar user={user} size={64} /><div className="text-sm"><b>{user.name}</b><p>{user.role === 'staff' ? 'Staff' : um ? `${db.plans.find((p) => p.id === um.planId)?.name} · ${statusOf(um)} · ends ${showDate(um.end)}` : 'No membership'}</p>{due > 0 && <p className="font-semibold text-red-700">Due Amount: {money(db, due)}</p>}</div></div>}
                        </div>
                    )}
                    <Card title="Find by Name">
                        <input type="search" aria-label="Find a member or staff" placeholder="Name, email, phone or code" value={q} onChange={(e) => setQ(e.target.value)} />
                        <div className="mt-3 space-y-2">{matches.map((u) => <button key={u.id} className="flex w-full items-center justify-between rounded-md border border-gray-200 p-2 text-left text-sm hover:border-indigo-500 dark:border-gray-700" onClick={() => record(u, 'manual')}><Person user={u} /><span className="font-semibold text-blue-600">Check in</span></button>)}{words.length > 1 && !matches.length && <p className="muted text-sm">No one found.</p>}</div>
                    </Card>
                    <Card title="Recent Check-ins">{visits.length ? <ul className="divide-y divide-gray-200 text-sm dark:divide-gray-700">{visits.slice(0, 8).map((a) => <li key={a.id} className="flex items-center justify-between py-2"><Person user={db.users.find((u) => u.id === a.userId)} /><span className="muted">{showTime(a.in)}</span></li>)}</ul> : <Empty>No check-ins today</Empty>}</Card>
                </div>
            </div>
        </Page>
    );
}
