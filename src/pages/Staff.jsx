import { useState } from 'react';
import { deleteUser, newCode } from '../actions.js';
import { save } from '../store.js';
import { DAYS, showDate, showTime, today } from '../rules.js';
import { askDelete, attempt, Badge, Card, Empty, Facts, Form, go, IconButton, Link, Modal, Page, Person, Table, Tabs, useMe } from '../ui.jsx';
import { checkPerson, personFields } from './Members.jsx';
import { Documents, PersonDetails } from './MemberView.jsx';
import { checkPassword, PasswordRules } from './Me.jsx';

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

export function StaffList() {
    const { db, can } = useMe();
    const [asking, setAsking] = useState(null);
    const type = (r) => db.staffTypes.find((t) => t.id === r.staffTypeId)?.name ?? '-';
    const toggle = (r) => attempt(() => save('users', { id: r.id, active: !r.active }), `Staff member is now ${r.active ? 'inactive' : 'active'}.`);
    return (
        <Page title="Staff Management" actions={can('add_staff') && <Link to="/staff/create" className="btn btn-primary">Add Staff</Link>}>
            <Table
                rows={db.users.filter((u) => u.role === 'staff')} search={(r) => `${r.name} ${r.email} ${r.phone}`} empty="No staff members found." start={{ col: 0 }}
                filters={[{ label: 'All Staff Types', options: db.staffTypes.map((t) => [t.id, t.name]), test: (r, v) => r.staffTypeId === Number(v) }, { label: 'All Statuses', options: [['1', 'Active'], ['0', 'Inactive']], test: (r, v) => r.active === (v === '1') }]}
                cols={[
                    { label: 'Staff Info', show: (r) => <Person user={r} to={`/staff/${r.id}`} />, sort: (r) => r.name }, { label: 'Phone Number', show: (r) => r.phone }, { label: 'Staff Type', show: type, sort: type },
                    { label: 'Joining Date', show: (r) => showDate(r.joined), sort: (r) => r.joined },
                    { label: 'Status', show: (r) => (can('edit_staff') ? <button title="Change status" onClick={() => toggle(r)}><Badge status={r.active ? 'active' : 'inactive'} /></button> : <Badge status={r.active ? 'active' : 'inactive'} />) },
                ]}
                actions={(r) => (
                    <>
                        <IconButton icon="eye" title="View Staff" to={`/staff/${r.id}`} />
                        {can('change_password') && <IconButton icon="key" title="Change Password" onClick={() => setAsking(r)} />}
                        {can('edit_staff') && <IconButton icon="edit" title="Edit Staff" to={`/staff/${r.id}/edit`} />}
                        {can('delete_staff') && <IconButton icon="trash" title="Delete Staff" danger onClick={() => askDelete('Are you sure you want to delete this staff member? Their class times are removed as well.', () => deleteUser(r.id), 'Staff member deleted successfully.')} />}
                    </>
                )}
            />
            {asking && (
                <Modal title={`Change Password: ${asking.name}`} onClose={() => setAsking(null)}>
                    <Form fields={[{ name: 'password', label: 'New Password', type: 'password', required: true }, { name: 'again', label: 'Confirm New Password', type: 'password', required: true }]} check={checkPassword} submit="Update Password" onCancel={() => setAsking(null)} onSave={() => (attempt(() => true, 'Password checked. The demo has no sign-in, so it is not saved.'), setAsking(null), {})}>
                        {(v) => <PasswordRules password={v.password} />}
                    </Form>
                </Modal>
            )}
        </Page>
    );
}

export function StaffForm({ id }) {
    const { db } = useMe();
    const old = db.users.find((u) => u.id === id && u.role === 'staff');
    if (id && !old) return <Page title="Staff not found" back="/staff" backText="Back to Staff" />;
    return (
        <Page title={old ? 'Edit Staff' : 'Add Staff'} back="/staff" backText="Back to Staff">
            <Card>
                <Form
                    start={old ?? { active: true, joined: today() }} check={checkPerson(db, id)} submit={old ? 'Update Staff' : 'Create Staff'}
                    fields={[
                        ...personFields, { heading: 'Professional Details' },
                        { name: 'staffTypeId', label: 'Staff Type', type: 'select', required: true, options: db.staffTypes.map((t) => [t.id, t.name]) }, { name: 'joined', label: 'Joining Date', type: 'date', required: true },
                        { name: 'blood', label: 'Blood Group', type: 'select', options: BLOOD.map((b) => [b, b]) }, { name: 'specialization', label: 'Specialization' },
                        { name: 'certifications', label: 'Certifications', wide: true, hint: 'Enter multiple certifications separated by commas (e.g., CPR, First Aid, Yoga Level 1)' }, { name: 'medical', label: 'Medical History', type: 'textarea' }, { name: 'active', label: 'Is Active', type: 'check' },
                    ]}
                    onSave={(v) => {
                        const saved = attempt(() => save('users', { ...(old ? {} : { role: 'staff', code: newCode(), createdAt: today() }), ...v, staffTypeId: Number(v.staffTypeId) }), `Staff member ${old ? 'updated' : 'created'} successfully.`);
                        if (saved) go(`/staff/${saved.id}`);
                        return {};
                    }}
                />
            </Card>
        </Page>
    );
}

const TABS = ['Personal Details', 'Professional Details', 'Schedule', 'Documents'];
export function StaffView({ id }) {
    const { db, can } = useMe();
    const [tab, setTab] = useState(TABS[0]);
    const user = db.users.find((u) => u.id === id && u.role === 'staff');
    if (!user) return <Page title="Staff not found" back="/staff" backText="Back to Staff" />;
    const slots = db.slots.filter((s) => s.staffId === id && !s.date).sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
    return (
        <Page title={user.name} back="/staff" backText="Back to Staff" actions={can('edit_staff') && <Link to={`/staff/${id}/edit`} className="btn btn-plain">Edit Staff</Link>}>
            <Card>
                <Tabs tabs={TABS} value={tab} onChange={setTab} />
                {tab === TABS[0] && <PersonDetails user={user} />}
                {tab === TABS[1] && <Facts rows={[['Staff Type', db.staffTypes.find((t) => t.id === user.staffTypeId)?.name], ['Joining Date', showDate(user.joined)], ['Blood Group', user.blood], ['Specialization', user.specialization], ['Certifications', user.certifications], ['Medical History', user.medical], ['Status', <Badge status={user.active ? 'active' : 'inactive'} />]]} />}
                {tab === TABS[2] && (slots.length ? <ul className="divide-y divide-gray-200 text-sm dark:divide-gray-700">{slots.map((s) => <li key={s.id} className="flex justify-between py-2"><span>{DAYS[s.day]}</span><span className="title font-medium">{db.classes.find((c) => c.id === s.classId)?.name}</span><span>{showTime(s.start)} - {showTime(s.end)}</span></li>)}</ul> : <Empty>No classes for this staff member.</Empty>)}
                {tab === TABS[3] && <Documents db={db} user={user} edit={can('edit_staff')} types={['ID Proof', 'Medical Report', 'Employment Contract', 'Other']} />}
            </Card>
        </Page>
    );
}
