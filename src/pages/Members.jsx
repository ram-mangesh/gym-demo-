import { useState } from 'react';
import { assignPlan, deleteUser, newCode } from '../actions.js';
import { add, commit } from '../store.js';
import { currentMembership, DAYS, frequency, FREQUENCIES, money, parse, showTime, statusOf, today } from '../rules.js';
import { askDelete, attempt, Badge, Card, Form, go, IconButton, Link, Page, Person, Table, useMe } from '../ui.jsx';

export function Members() {
    const { db, can } = useMe();
    const rows = db.users.filter((u) => u.role === 'member').map((u) => ({ ...u, um: currentMembership(db, u.id) }));
    const plan = (row) => db.plans.find((p) => p.id === row.um?.planId)?.name ?? '-';
    const day = (name, get, compare) => ({ label: name, type: 'date', more: true, test: (row, value) => Boolean(get(row)) && compare(get(row), value) });
    const from = (a, b) => a >= b;
    const to = (a, b) => a <= b;
    return (
        <Page title="Member Management" actions={can('add_member') && <Link to="/members/create" className="btn btn-primary">Add Member</Link>}>
            <Table
                rows={rows} search={(r) => `${r.name} ${r.email} ${r.phone}`} empty="No members found." start={{ col: 5, desc: true }}
                filters={[
                    { label: 'All Memberships', options: db.plans.map((p) => [p.id, p.name]), test: (r, v) => r.um?.planId === Number(v) },
                    { label: 'All Statuses', options: [['active', 'Active'], ['expired', 'Expired'], ['upcoming', 'Upcoming'], ['none', 'No Membership']], test: (r, v) => (r.um ? statusOf(r.um) : 'none') === v },
                    { label: 'All Frequencies', more: true, options: FREQUENCIES.map((f) => [f.id, f.name]), test: (r, v) => r.um?.frequencyId === Number(v) },
                    day('Start Date From', (r) => r.um?.start, from), day('Start Date To', (r) => r.um?.start, to),
                    day('Expiry Date From', (r) => r.um?.end, from), day('Expiry Date To', (r) => r.um?.end, to),
                    day('Created From', (r) => r.createdAt, from), day('Created To', (r) => r.createdAt, to),
                ]}
                cols={[
                    { label: 'Member Info', show: (r) => <Person user={r} to={`/members/${r.id}`} />, sort: (r) => r.name },
                    { label: 'Current Membership', show: plan, sort: plan },
                    { label: 'Frequency', show: (r) => (r.um ? frequency(r.um.frequencyId).name : '-') },
                    { label: 'Status', show: (r) => (r.um ? <Badge status={statusOf(r.um)} /> : '-'), sort: (r) => (r.um ? statusOf(r.um) : '') },
                    { label: 'Membership Period', show: (r) => (r.um ? <span className="whitespace-nowrap">{r.um.start}<br />{r.um.end}</span> : '-'), sort: (r) => r.um?.end },
                    { label: 'Created At', show: (r) => <span className="whitespace-nowrap">{r.createdAt}</span>, sort: (r) => r.createdAt },
                ]}
                actions={(r) => (
                    <>
                        <IconButton icon="eye" title="View Member" to={`/members/${r.id}`} />
                        {can('edit_member') && <IconButton icon="edit" title="Edit Member" to={`/members/${r.id}/edit`} />}
                        {can('delete_member') && <IconButton icon="trash" title="Delete Member" danger onClick={() => askDelete('Are you sure you want to delete this member?', () => deleteUser(r.id), 'Member deleted successfully.')} />}
                    </>
                )}
            />
        </Page>
    );
}

export const personFields = [
    { name: 'photo', label: 'Profile Photo', type: 'image', round: true },
    { heading: 'Basic Information' },
    { name: 'name', label: 'Full Name', required: true, minLength: 3 },
    { name: 'email', label: 'Email Address', type: 'email', required: true },
    { name: 'phone', label: 'Phone Number', type: 'tel', required: true },
    { name: 'dob', label: 'Date of Birth', type: 'date' },
    { name: 'gender', label: 'Gender', type: 'select', options: [['male', 'Male'], ['female', 'Female'], ['other', 'Other']] },
    { heading: 'Address' },
    { name: 'address', label: 'Street Address', wide: true },
    { name: 'city', label: 'City' },
    { name: 'state', label: 'State' },
    { heading: 'Emergency Contact' },
    { name: 'emergencyName', label: 'Emergency Contact Name' },
    { name: 'emergencyPhone', label: 'Emergency Contact Phone', type: 'tel' },
];
export const checkPerson = (db, id) => (v) => {
    if (db.users.some((u) => u.id !== id && u.email.toLowerCase() === v.email.toLowerCase())) return { email: 'The email has already been taken.' };
    if (v.dob && v.dob >= today()) return { dob: 'The date of birth must be before today.' };
    return {};
};

export const planFields = (db, { min } = {}) => (v) => {
    const plan = db.plans.find((p) => p.id === Number(v.planId));
    const end = (frequencyId, start) => ({ end: frequencyId && start ? frequency(frequencyId).end(start) : '' });
    return [
        { name: 'planId', label: 'Membership Name', type: 'select', required: true, placeholder: 'Select Membership', options: db.plans.filter((p) => p.active || p.id === Number(v.planId)).map((p) => [p.id, p.name]), also: () => ({ frequencyId: '', end: '', slotIds: [] }) },
        { name: 'frequencyId', label: 'Membership Frequency', type: 'select', required: true, placeholder: 'Select Frequency', options: (plan?.prices ?? []).map((p) => [p.frequencyId, `${frequency(p.frequencyId).name} (${money(db, p.price)})`]), also: (value, old) => end(value, old.start) },
        { name: 'start', label: 'Membership Start Date', type: 'date', required: true, min, also: (value, old) => end(old.frequencyId, value) },
        { name: 'end', label: 'Membership Expiry Date', type: 'date', required: true },
        { name: 'auto', label: 'Auto Renewal', type: 'check' },
    ];
};

/** The weekly times of the classes in a plan, to tick. */
export function SlotPicker({ db, classIds, value, onChange }) {
    const classes = db.classes.filter((c) => classIds.includes(c.id));
    const [day, setDay] = useState(parse(today()).getDay());
    const slots = db.slots.filter((s) => !s.date && s.day === day && classIds.includes(s.classId));
    return (
        <div className="mt-5">
            <h3 className="title font-semibold">Select Time Slots</h3>
            <div className="my-3 flex flex-wrap gap-2">
                {DAYS.map((name, i) => {
                    const count = db.slots.filter((s) => value.includes(s.id) && s.day === i).length;
                    return <button type="button" key={name} aria-pressed={day === i} onClick={() => setDay(i)} className={`btn ${day === i ? 'btn-primary' : 'btn-plain'}`}>{name.slice(0, 3)}{count ? ` (${count})` : ''}</button>;
                })}
            </div>
            {classes.map((c) => {
                const own = slots.filter((s) => s.classId === c.id);
                return (
                    <div key={c.id} className="mb-3">
                        <p className="mb-1 text-sm font-medium">{c.name}</p>
                        {own.length ? (
                            <div className="flex flex-wrap gap-2">
                                {own.map((s) => (
                                    <label key={s.id} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${value.includes(s.id) ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900' : 'border-gray-300 dark:border-gray-600'}`}>
                                        <input type="checkbox" checked={value.includes(s.id)} onChange={() => onChange(value.includes(s.id) ? value.filter((one) => one !== s.id) : [...value, s.id])} />
                                        {showTime(s.start)} - {showTime(s.end)} · {db.users.find((u) => u.id === s.staffId)?.name}
                                    </label>
                                ))}
                            </div>
                        ) : <p className="muted text-sm">No time slots available for this day</p>}
                    </div>
                );
            })}
        </div>
    );
}
/** A member cannot be in two classes at the same time. */
export function slotClash(db, ids) {
    const slots = db.slots.filter((s) => ids.includes(s.id));
    return slots.some((a, i) => slots.slice(i + 1).some((b) => a.day === b.day && a.start < b.end && b.start < a.end));
}

export function MemberForm({ id }) {
    const { db } = useMe();
    const old = db.users.find((u) => u.id === id && u.role === 'member');
    const [person, setPerson] = useState(null);
    const [typed, setTyped] = useState({});
    if (id && !old) return <Page title="Member not found" back="/members" backText="Back to Members" />;

    const savePerson = (draft, v) => (old ? Object.assign(draft.users.find((u) => u.id === id), v) : add(draft, 'users', { ...v, role: 'member', active: true, code: newCode(), createdAt: today() }));
    const savePlan = (v, button) => {
        const planId = Number(v.planId);
        const slotIds = v.slotIds ?? [];
        if (v.end <= v.start || v.end < today()) return { end: 'Cannot create an expired membership. The end date must be in the future.' };
        if (slotClash(db, slotIds)) return { form: 'Two of the chosen class times overlap.' };
        const made = attempt(() => commit((draft) => {
            const user = savePerson(draft, person);
            return assignPlan(draft, { ...v, userId: user.id, planId, frequencyId: Number(v.frequencyId), slotIds, invoice: button === 'Generate Invoice' });
        }), 'Member created successfully.');
        if (made) go(made.invoice ? `/invoices/${made.invoice.id}` : `/members/${made.um.userId}`);
    };

    return (
        <Page title={old ? 'Edit Member' : 'Add Member'} back="/members" backText="Back to Members">
            <Card>
                {!person ? (
                    <Form
                        key="person" fields={personFields} start={old ?? typed} check={checkPerson(db, id)} submit={old ? 'Save Changes' : 'Assign Membership'} others={old ? [] : ['Save & Exit']}
                        onSave={(v, button) => {
                            if (!old && !button) return setPerson(v) ?? {};
                            const saved = attempt(() => commit((draft) => savePerson(draft, v)), old ? 'Member updated successfully.' : 'Member created successfully.');
                            if (saved) go(`/members/${saved.id}`);
                            return {};
                        }}
                    />
                ) : (
                    <>
                        <button className="btn btn-plain mb-5" onClick={() => (setTyped(person), setPerson(null))}>Previous</button>
                        <Form key="plan" fields={planFields(db)} start={{ start: today(), slotIds: [] }} others={['Generate Invoice']} submit="Save" onSave={(v, button) => savePlan(v, button) ?? {}}>
                            {(v, set) => {
                                const plan = db.plans.find((p) => p.id === Number(v.planId));
                                return plan && (
                                    <>
                                        <p className="mt-4 text-sm"><b>Membership Services:</b> {db.services.filter((s) => plan.serviceIds.includes(s.id)).map((s) => s.name).join(', ')}</p>
                                        <SlotPicker db={db} classIds={plan.classIds} value={v.slotIds} onChange={(slotIds) => set({ slotIds })} />
                                    </>
                                );
                            }}
                        </Form>
                    </>
                )}
            </Card>
        </Page>
    );
}
