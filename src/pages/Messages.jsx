import { useState } from 'react';
import { remove, save } from '../store.js';
import { currentMembership, now, showDateTime, statusOf } from '../rules.js';
import { askDelete, attempt, Avatar, Badge, Card, Empty, Form, go, IconButton, Link, Page, Table, useMe } from '../ui.jsx';

/** Everybody a message goes to. With a class, members whose running plan has it, or staff who teach it. */
export function receivers(db, m) {
    const people = db.users.filter((u) => u.role === (m.to === 'staff' ? 'staff' : 'member'));
    if (m.picked) return people.filter((u) => m.userIds.includes(u.id));
    const classId = Number(m.classId);
    if (!classId) return people;
    if (m.to === 'staff') return people.filter((u) => db.slots.some((s) => s.staffId === u.id && s.classId === classId));
    return people.filter((u) => {
        const um = currentMembership(db, u.id);
        return um && statusOf(um) === 'active' && db.plans.find((p) => p.id === um.planId)?.classIds.includes(classId);
    });
}
const group = (db, m) => (m.picked ? `${m.userIds.length} selected ${m.to}` : m.classId ? `${m.to === 'staff' ? 'Staff' : 'Members'} of ${db.classes.find((c) => c.id === m.classId)?.name}` : `All ${m.to}`);

export function Messages() {
    const { db, can } = useMe();
    return (
        <Page title="Messages" actions={can('add_message') && <Link to="/messages/create" className="btn btn-primary">Create Message</Link>}>
            <Table
                rows={db.messages} search={(r) => `${r.subject} ${r.body}`} empty="No messages found." start={{ col: 3, desc: true }}
                filters={[{ label: 'Members and Staff', options: [['members', 'Members'], ['staff', 'Staff']], test: (r, v) => r.to === v }]}
                cols={[{ label: 'Subject', show: (r) => <Link to={`/messages/${r.id}`} className="title font-medium hover:underline">{r.subject}</Link>, sort: (r) => r.subject }, { label: 'Recipients', show: (r) => group(db, r) }, { label: 'Sent By', show: (r) => db.users.find((u) => u.id === r.fromId)?.name ?? '-' }, { label: 'Created At', show: (r) => showDateTime(r.createdAt), sort: (r) => r.createdAt }]}
                actions={(r) => <><IconButton icon="eye" title="View Message" to={`/messages/${r.id}`} />{can('edit_message') && <IconButton icon="edit" title="Edit Message" to={`/messages/${r.id}/edit`} />}{can('delete_message') && <IconButton icon="trash" title="Delete Message" danger onClick={() => askDelete('Are you sure you want to delete this message?', () => remove('messages', r.id), 'Message deleted successfully.')} />}</>}
            />
        </Page>
    );
}

export function MessageForm({ id }) {
    const { db, me } = useMe();
    const old = db.messages.find((m) => m.id === id);
    const [q, setQ] = useState('');
    if (id && !old) return <Page title="Message not found" back="/messages" />;
    return (
        <Page title={old ? 'Edit Message' : 'Create Message'} back="/messages">
            <Card>
                <Form
                    start={old ? { ...old, who: old.picked ? 'some' : old.classId ? 'class' : 'all' } : { to: 'members', who: 'all', userIds: [], classId: '' }} submit={old ? 'Update Message' : 'Send Message'}
                    fields={(v) => [
                        { name: 'subject', label: 'Subject', required: true, wide: true }, { name: 'body', label: 'Message', type: 'textarea', rows: 6, required: true, maxLength: 5000 },
                        { name: 'to', label: 'Recipient Type', type: 'select', required: true, options: [['members', 'Members'], ['staff', 'Staff']], also: () => ({ userIds: [] }) },
                        { name: 'who', label: 'Send To', type: 'select', required: true, options: [['all', `All ${v.to || 'recipients'}`], ['class', 'One activity class'], ['some', 'Selected people']] },
                        ...(v.who === 'class' ? [{ name: 'classId', label: 'Activity Class', type: 'select', required: true, options: db.classes.map((c) => [c.id, c.name]) }] : []),
                    ]}
                    check={(v) => (v.who === 'some' && !v.userIds.length ? { form: 'Select at least one person.' } : {})}
                    onSave={({ who, ...v }) => {
                        const saved = attempt(() => save('messages', { ...(old ? {} : { fromId: me.id, createdAt: now() }), ...v, picked: who === 'some', userIds: who === 'some' ? v.userIds : [], classId: who === 'class' ? Number(v.classId) : null }), `Message ${old ? 'updated' : 'saved'}. The demo sends nothing outside your browser.`);
                        if (saved) go(`/messages/${saved.id}`);
                        return {};
                    }}
                >
                    {(v, set) => v.who === 'some' && (
                        <div className="mt-4">
                            <input type="search" placeholder={`Search ${v.to}...`} aria-label="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
                            <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">
                                {db.users.filter((u) => u.role === (v.to === 'staff' ? 'staff' : 'member') && u.name.toLowerCase().includes(q.trim().toLowerCase())).map((u) => <label key={u.id} className="flex items-center gap-2 p-1 text-sm"><input type="checkbox" checked={v.userIds.includes(u.id)} onChange={() => set({ userIds: v.userIds.includes(u.id) ? v.userIds.filter((one) => one !== u.id) : [...v.userIds, u.id] })} /><Avatar user={u} size={28} />{u.name}</label>)}
                            </div>
                            <p className="muted mt-2 text-xs">{v.userIds.length} selected</p>
                        </div>
                    )}
                </Form>
            </Card>
        </Page>
    );
}

export function MessageView({ id }) {
    const { db, can } = useMe();
    const m = db.messages.find((one) => one.id === id);
    if (!m) return <Page title="Message not found" back="/messages" />;
    const people = receivers(db, m);
    return (
        <Page title={m.subject} back="/messages" actions={can('edit_message') && <Link to={`/messages/${id}/edit`} className="btn btn-plain">Edit Message</Link>}>
            <Card>
                <p className="muted mb-4 text-sm">{db.users.find((u) => u.id === m.fromId)?.name ?? '-'} · {showDateTime(m.createdAt)} · {group(db, m)}</p>
                <p className="whitespace-pre-line">{m.body}</p>
                <h2 className="title mb-3 mt-8 font-semibold">Recipients ({people.length})</h2>
                {people.length ? <div className="flex flex-wrap gap-2">{people.map((u) => <Badge key={u.id} color="blue">{u.name}</Badge>)}</div> : <Empty>No recipients</Empty>}
            </Card>
        </Page>
    );
}
