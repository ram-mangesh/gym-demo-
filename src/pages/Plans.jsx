import { commit, remove, save } from '../store.js';
import { addDays, frequency, FREQUENCIES, money, statusOf } from '../rules.js';
import { ask, askDelete, attempt, Badge, Card, Crud, Form, go, Icon, IconButton, Link, Page, Person, Table, toast, useMe } from '../ui.jsx';

const activeFilter = { label: 'All Statuses', options: [['1', 'Active'], ['0', 'Inactive']], test: (r, v) => r.active === (v === '1') };
const sameName = (rows, v, id) => rows.some((r) => r.id !== id && r.name.toLowerCase() === v.name.toLowerCase()) && { name: 'The name has already been taken.' };

export function Services() {
    const { db } = useMe();
    return (
        <Crud
            title="Service Management" one="Service" table="services" rows={db.services} search={(r) => r.name} filters={[activeFilter]} blank={{ active: true }}
            perms={{ add: 'add_service', edit: 'edit_service', del: 'delete_service' }} check={(v) => sameName(db.services, v, v.id)}
            cols={[{ label: 'Name', show: (r) => <span className="title font-medium">{r.name}</span>, sort: (r) => r.name }, { label: 'Memberships', show: (r) => db.plans.filter((p) => p.serviceIds.includes(r.id)).map((p) => p.name).join(', ') || '-' }, { label: 'Status', show: (r) => <Badge status={r.active ? 'active' : 'inactive'} /> }]}
            fields={[{ name: 'name', label: 'Name', required: true, minLength: 3, wide: true }, { name: 'active', label: 'Active', type: 'check' }]}
            onSave={(v) => save('services', v)}
            deleteText="Are you sure you want to delete this service? This will also remove it from all memberships."
            onDelete={(r) => commit((d) => {
                d.services = d.services.filter((s) => s.id !== r.id);
                d.plans.forEach((p) => (p.serviceIds = p.serviceIds.filter((id) => id !== r.id)));
            })}
        />
    );
}

export function Plans() {
    const { db, can } = useMe();
    const del = (plan) => {
        if (db.userMemberships.some((um) => um.planId === plan.id)) return toast('Cannot delete membership as it is assigned to one or more users.', 'error');
        return askDelete('Are you sure you want to delete this membership?', () => remove('plans', plan.id), 'Membership deleted successfully.');
    };
    const names = (rows, ids) => rows.filter((r) => ids.includes(r.id)).map((r) => r.name).join(', ');
    return (
        <Page title="Membership Management" actions={can('add_membership') && <Link to="/memberships/create" className="btn btn-primary">Add Membership</Link>}>
            <Table
                rows={db.plans} search={(r) => `${r.name} ${r.tagline}`} filters={[activeFilter]} empty="No memberships found."
                cols={[
                    { label: 'Name', show: (r) => <><b className="title block">{r.name}</b><span className="muted text-xs">{r.tagline}</span></>, sort: (r) => r.name },
                    { label: 'Frequency & Price', show: (r) => r.prices.map((p) => <span key={p.frequencyId} className="block whitespace-nowrap">{frequency(p.frequencyId).name}: {money(db, p.price)}</span>) },
                    { label: 'Services', show: (r) => names(db.services, r.serviceIds) || '-' },
                    { label: 'Activity Classes', show: (r) => names(db.classes, r.classIds) || '-' },
                    { label: 'Members', show: (r) => db.userMemberships.filter((um) => um.planId === r.id && statusOf(um) === 'active').length },
                    { label: 'Status', show: (r) => <Badge status={r.active ? 'active' : 'inactive'} /> },
                ]}
                actions={(r) => <>{can('edit_membership') && <IconButton icon="edit" title="Edit Membership" to={`/memberships/${r.id}/edit`} />}{can('delete_membership') && <IconButton icon="trash" title="Delete Membership" danger onClick={() => del(r)} />}</>}
            />
        </Page>
    );
}

export function PlanForm({ id }) {
    const { db } = useMe();
    const old = db.plans.find((p) => p.id === id);
    if (id && !old) return <Page title="Membership not found" back="/memberships" />;
    const used = db.userMemberships.some((um) => um.planId === id);
    const saveIt = (v) => {
        const prices = v.prices.map((p) => ({ frequencyId: Number(p.frequencyId), price: Number(p.price) }));
        if (!prices.length || prices.some((p, i) => !p.frequencyId || v.prices[i].price === '' || !(p.price >= 0))) return { form: 'Choose a frequency and enter a price in every row.' };
        if (new Set(prices.map((p) => p.frequencyId)).size < prices.length) return { form: 'Each frequency can be used only once.' };
        const gone = db.userMemberships.find((um) => um.planId === id && !prices.some((p) => p.frequencyId === um.frequencyId));
        if (gone) return { form: `Members use the ${frequency(gone.frequencyId).name} frequency, so it must stay.` };
        const finish = () => attempt(() => save('plans', { ...v, prices }), `Membership ${old ? 'updated' : 'created'} successfully.`) && go('/memberships');
        if (used) ask({ text: 'Changes will be applied to existing members on this membership as well.', yes: 'Update Membership' }).then((yes) => yes && finish());
        else finish();
        return {};
    };
    return (
        <Page title={old ? 'Edit Membership' : 'Create Membership'} back="/memberships">
            <Card>
                <Form
                    start={old ?? { active: true, serviceIds: [], classIds: [], prices: [{ frequencyId: 3, price: '' }] }} check={(v) => sameName(db.plans, v, id)} onSave={saveIt} submit={old ? 'Update Membership' : 'Create Membership'}
                    fields={(v, set) => [
                        { name: 'name', label: 'Name', required: true, minLength: 3 }, { name: 'tagline', label: 'Tagline', required: true }, { name: 'description', label: 'Description', type: 'textarea', required: true },
                        { key: 'prices', node: (
                            <div>
                                <p className="mb-1 text-sm font-medium">Frequency & Price *</p>
                                {v.prices.map((row, i) => {
                                    const put = (patch) => set({ prices: v.prices.map((one, k) => (k === i ? { ...one, ...patch } : one)) });
                                    return (
                                        <div key={i} className="mb-2 flex gap-2">
                                            <select aria-label="Frequency" value={row.frequencyId} onChange={(e) => put({ frequencyId: e.target.value })}><option value="">Select Frequency</option>{FREQUENCIES.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
                                            <input type="number" min="0" step="any" aria-label="Price" placeholder="Enter Price" value={row.price} onChange={(e) => put({ price: e.target.value })} />
                                            <button type="button" className="btn btn-plain" aria-label="Remove frequency" disabled={v.prices.length === 1} onClick={() => set({ prices: v.prices.filter((_, k) => k !== i) })}><Icon name="close" /></button>
                                        </div>
                                    );
                                })}
                                <button type="button" className="text-sm font-medium text-blue-600" onClick={() => set({ prices: [...v.prices, { frequencyId: '', price: '' }] })}>+ Add Frequency</button>
                            </div>
                        ) },
                        { name: 'serviceIds', label: 'Services', type: 'checks', required: true, options: db.services.filter((s) => s.active || v.serviceIds.includes(s.id)).map((s) => [s.id, s.name]) },
                        { name: 'classIds', label: 'Activity Classes', type: 'checks', required: true, options: db.classes.map((c) => [c.id, c.name]) },
                        { name: 'active', label: 'Active', type: 'check' },
                    ]}
                />
            </Card>
        </Page>
    );
}

export function UserMemberships() {
    const { db } = useMe();
    const user = (r) => db.users.find((u) => u.id === r.userId);
    const plan = (r) => db.plans.find((p) => p.id === r.planId)?.name;
    const date = (label, key, test) => ({ label, type: 'date', more: true, test: (r, v) => test(r[key], v) });
    return (
        <Page title="User Memberships">
            <Table
                rows={db.userMemberships} search={(r) => `${user(r)?.name} ${user(r)?.email}`} start={{ col: 4, desc: true }}
                filters={[
                    { label: 'All Memberships', options: db.plans.map((p) => [p.id, p.name]), test: (r, v) => r.planId === Number(v) },
                    { label: 'All Statuses', options: [['active', 'Active'], ['expired', 'Expired'], ['upcoming', 'Upcoming']], test: (r, v) => statusOf(r) === v },
                    { label: 'All Frequencies', more: true, options: FREQUENCIES.map((f) => [f.id, f.name]), test: (r, v) => r.frequencyId === Number(v) },
                    { label: 'Auto Renewal', more: true, options: [['1', 'Yes'], ['0', 'No']], test: (r, v) => r.auto === (v === '1') },
                    date('Start Date From', 'start', (a, b) => a >= b), date('Start Date To', 'start', (a, b) => a <= b), date('Expiry Date From', 'end', (a, b) => a >= b), date('Expiry Date To', 'end', (a, b) => a <= b),
                ]}
                cols={[
                    { label: 'Member Info', show: (r) => <Person user={user(r)} to={`/members/${r.userId}`} />, sort: (r) => user(r)?.name },
                    { label: 'Membership', show: plan, sort: plan }, { label: 'Frequency', show: (r) => frequency(r.frequencyId).name }, { label: 'Status', show: (r) => <Badge status={statusOf(r)} />, sort: statusOf },
                    { label: 'Start Date', show: (r) => r.start, sort: (r) => r.start }, { label: 'Expiry Date', show: (r) => r.end, sort: (r) => r.end },
                    { label: 'Auto Renewal', show: (r) => (r.auto ? 'Yes' : 'No') }, { label: 'Next Renewal', show: (r) => (r.auto ? addDays(r.end, 1) : '-') },
                ]}
            />
        </Page>
    );
}
