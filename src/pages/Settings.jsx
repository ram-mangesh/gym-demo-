import { useState } from 'react';
import { PERMISSIONS } from '../seed.js';
import { commit, remove, save } from '../store.js';
import { formatMoney, money, showDate } from '../rules.js';
import { askDelete, attempt, Badge, Card, Crud, Form, IconButton, label, Page, toast, useMe } from '../ui.jsx';

const taken = (rows, key, text) => (v) => (rows.some((r) => r.id !== v.id && String(r[key]).toLowerCase() === String(v[key]).toLowerCase()) ? { [key]: text ?? 'The name has already been taken.' } : {});
const bold = (key) => (r) => <span className="title font-medium">{r[key]}</span>;
const slug = (text) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function Business() {
    const { db } = useMe();
    return (
        <Page title="Business Settings">
            <Card>
                <Form
                    start={db.gym} submit="Save Settings"
                    fields={[
                        { name: 'logo', label: 'Logo', type: 'image' }, { heading: 'Business Details' },
                        { name: 'name', label: 'Business Name', required: true }, { name: 'email', label: 'Email Address', type: 'email', required: true }, { name: 'phone', label: 'Phone Number', type: 'tel', required: true }, { name: 'website', label: 'Website', type: 'url' }, { name: 'address', label: 'Address', type: 'textarea', required: true, maxLength: 500 },
                        { name: 'currencyId', label: 'Currency', type: 'select', required: true, options: db.currencies.map((c) => [c.id, `${c.name} (${c.symbol})`]) }, { name: 'timezone', label: 'Timezone', type: 'select', required: true, hint: 'The demo shows the time of your device.', options: (Intl.supportedValuesOf?.('timeZone') ?? ['Asia/Kolkata', 'UTC']).concat(db.gym.timezone).filter((z, i, all) => all.indexOf(z) === i).map((z) => [z, z]) },
                    ]}
                    onSave={(v) => (attempt(() => commit((d) => void (d.gym = { ...v, currencyId: Number(v.currencyId) })), 'Business settings updated successfully.'), {})}
                />
            </Card>
        </Page>
    );
}

export function Currencies() {
    const { db } = useMe();
    return (
        <Crud
            title="Currencies" one="Currency" table="currencies" rows={db.currencies} search={(r) => `${r.name} ${r.code}`} check={taken(db.currencies, 'code', 'The code has already been taken.')} blank={{ decimals: 2, point: '.', thousands: ',' }}
            cols={[{ label: 'Name', show: bold('name'), sort: (r) => r.name }, { label: 'Code', show: (r) => r.code }, { label: 'Symbol', show: (r) => r.symbol }, { label: 'Preview', show: (r) => formatMoney(1234567.891, r) }, { label: 'Default Currency', show: (r) => (r.id === db.gym.currencyId ? <Badge color="green">Default</Badge> : <button className="text-sm text-blue-600" onClick={() => attempt(() => commit((d) => void (d.gym.currencyId = r.id)), 'Default currency changed.')}>Set as default</button>) }]}
            fields={[{ name: 'name', label: 'Name', required: true }, { name: 'code', label: 'Code', required: true, maxLength: 3, minLength: 3 }, { name: 'symbol', label: 'Symbol', required: true, maxLength: 5 }, { name: 'decimals', label: 'Decimal Places', type: 'number', required: true, min: 0, max: 4, whole: true }, { name: 'point', label: 'Decimal Point', type: 'select', required: true, options: [['.', 'Dot (.)'], [',', 'Comma (,)']] }, { name: 'thousands', label: 'Thousands Separator', type: 'select', options: [[',', 'Comma (,)'], ['.', 'Dot (.)'], ["'", "Apostrophe (')"]] }]}
            onSave={(v) => {
                if (v.point === v.thousands) throw new Error('The decimal point and the thousands separator must differ.');
                return save('currencies', { ...v, thousands: v.thousands || ' ', code: v.code.toUpperCase() });
            }}
            onDelete={(r) => {
                if (r.id === db.gym.currencyId) throw new Error('Cannot delete the default currency.');
                remove('currencies', r.id);
            }}
        />
    );
}

export function Taxes() {
    const { db } = useMe();
    return (
        <Crud
            title="Manage Taxes" one="Tax" table="taxes" rows={db.taxes} search={(r) => r.name} check={taken(db.taxes, 'name')}
            cols={[{ label: 'Name', show: bold('name'), sort: (r) => r.name }, { label: 'Percentage', show: (r) => `${r.rate}%`, sort: (r) => r.rate }]}
            fields={[{ name: 'name', label: 'Name', required: true, minLength: 3 }, { name: 'rate', label: 'Percentage', type: 'number', required: true, min: 0, max: 100 }]}
            onSave={(v) => save('taxes', v)}
            onDelete={(r) => commit((d) => {
                d.taxes = d.taxes.filter((t) => t.id !== r.id);
                d.products.forEach((p) => (p.taxIds = p.taxIds.filter((id) => id !== r.id)));
            })}
        />
    );
}

export function Products() {
    const { db } = useMe();
    return (
        <Crud
            title="Manage Products" one="Product" table="products" rows={db.products} search={(r) => `${r.name} ${r.code} ${r.description}`} blank={{ taxIds: [] }} check={taken(db.products, 'code', 'The product code has already been taken.')}
            cols={[{ label: 'Product Name', show: (r) => <><b className="title block">{r.name}</b><span className="muted text-xs">{r.description}</span></>, sort: (r) => r.name }, { label: 'Product Code', show: (r) => r.code }, { label: 'Price', show: (r) => money(db, r.price), sort: (r) => r.price }, { label: 'Quantity', show: (r) => r.quantity, sort: (r) => r.quantity }, { label: 'Expiry Date', show: (r) => (r.expiry ? showDate(r.expiry) : '-'), sort: (r) => r.expiry }, { label: 'Taxes', show: (r) => db.taxes.filter((t) => r.taxIds.includes(t.id)).map((t) => t.name).join(', ') || '-' }]}
            fields={[{ name: 'name', label: 'Product Name', required: true }, { name: 'code', label: 'Product Code', required: true, maxLength: 50 }, { name: 'price', label: 'Price', type: 'number', required: true, min: 0 }, { name: 'quantity', label: 'Quantity', type: 'number', required: true, min: 0, whole: true }, { name: 'expiry', label: 'Expiry Date', type: 'date' }, { name: 'description', label: 'Description', type: 'textarea', maxLength: 255 }, { name: 'taxIds', label: 'Taxes', type: 'checks', options: db.taxes.map((t) => [t.id, `${t.name} (${t.rate}%)`]) }]}
            onSave={(v) => save('products', v)} onDelete={(r) => remove('products', r.id)}
        />
    );
}

export function StaffTypes() {
    const { db } = useMe();
    return (
        <Crud
            title="Manage Staff Types" one="Staff Type" table="staff types" rows={db.staffTypes} search={(r) => `${r.name} ${r.description}`} check={taken(db.staffTypes, 'name')}
            cols={[{ label: 'Name', show: bold('name'), sort: (r) => r.name }, { label: 'Slug', show: (r) => r.slug }, { label: 'Description', show: (r) => r.description || '-' }, { label: 'Staff', show: (r) => db.users.filter((u) => u.staffTypeId === r.id).length }]}
            fields={[{ name: 'name', label: 'Name', required: true, wide: true }, { name: 'description', label: 'Description', type: 'textarea' }]}
            onSave={(v) => save('staffTypes', { ...v, slug: slug(v.name) })}
            onDelete={(r) => {
                if (db.users.some((u) => u.staffTypeId === r.id)) throw new Error('This staff type is in use. Change the type of its staff first.');
                remove('staffTypes', r.id);
            }}
        />
    );
}

export function Metrics() {
    const { db } = useMe();
    return (
        <Crud
            title="Manage Body Metrics" one="Body Metric" table="body metric types" rows={db.metrics} start={{ col: 3 }} search={(r) => r.name} check={taken(db.metrics, 'name')} blank={{ order: db.metrics.length + 1 }}
            cols={[{ label: 'Name', show: bold('name'), sort: (r) => r.name }, { label: 'Unit', show: (r) => r.unit || '-' }, { label: 'Description', show: (r) => r.description || '-' }, { label: 'Display Order', show: (r) => r.order, sort: (r) => r.order }]}
            fields={[{ name: 'name', label: 'Name', required: true }, { name: 'unit', label: 'Unit', maxLength: 50 }, { name: 'order', label: 'Display Order', type: 'number', required: true, min: 0, whole: true }, { name: 'description', label: 'Description', type: 'textarea' }]}
            onSave={(v) => save('metrics', { ...v, slug: slug(v.name) })}
            deleteText="Are you sure you want to delete this body metric? Its measurements are deleted as well."
            onDelete={(r) => commit((d) => {
                d.metrics = d.metrics.filter((m) => m.id !== r.id);
                [...d.measurements, ...d.targets].forEach((row) => delete row.values[r.id]);
                d.measurements = d.measurements.filter((m) => Object.keys(m.values).length);
            })}
        />
    );
}

export function Roles() {
    const { db } = useMe();
    const [open, setOpen] = useState(null);
    const del = (r) => {
        if (r.id === db.session.roleId) return toast('You are using this role now. Choose another one under "View as" first.', 'error');
        return askDelete('Are you sure you want to delete this role?', () => remove('roles', r.id), 'Role deleted successfully.');
    };
    if (open) {
        const admin = open.key === 'admin';
        return (
            <Page title={open.id ? `Edit Role: ${open.name}` : 'Create New Role'} actions={<button className="btn btn-dark" onClick={() => setOpen(null)}>Back to List</button>}>
                <Card>
                    <Form
                        start={open} submit="Save" onCancel={() => setOpen(null)} fields={[{ name: 'name', label: 'Role Name', required: true, minLength: 3, wide: true }]} check={taken(db.roles, 'name')}
                        onSave={(v) => {
                            // Without these the admin could not get back to this page.
                            const permissions = admin ? [...new Set([...v.permissions, 'manage_roles', 'view_dashboard'])] : v.permissions;
                            if (attempt(() => save('roles', { key: '', system: false, ...v, permissions }), `Role ${open.id ? 'updated' : 'created'} successfully.`)) setOpen(null);
                            return {};
                        }}
                    >
                        {(v, set) => (
                            <div className="mt-6 space-y-5">
                                {admin && <p className="muted text-sm">The admin role always keeps Role Management and the dashboard.</p>}
                                {Object.entries(PERMISSIONS).map(([group, list]) => {
                                    const all = list.every((p) => v.permissions.includes(p));
                                    const put = (names, on) => set({ permissions: on ? [...new Set([...v.permissions, ...names])] : v.permissions.filter((p) => !names.includes(p)) });
                                    return (
                                        <fieldset key={group} className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                                            <label className="title mb-2 flex items-center gap-2 font-semibold"><input type="checkbox" checked={all} onChange={() => put(list, !all)} />{group}</label>
                                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{list.map((p) => <label key={p} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.permissions.includes(p)} onChange={(e) => put([p], e.target.checked)} />{label(p)}</label>)}</div>
                                        </fieldset>
                                    );
                                })}
                            </div>
                        )}
                    </Form>
                </Card>
            </Page>
        );
    }
    return (
        <Page title="Manage User Roles and Permissions" note='Try a role under "View as" at the top.' actions={<button className="btn btn-primary" onClick={() => setOpen({ name: '', permissions: ['view_dashboard'] })}>Create New Role</button>}>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {db.roles.map((r) => (
                    <Card key={r.id} title={r.name} action={<span><IconButton icon="edit" title="Edit Role" onClick={() => setOpen(r)} />{!r.system && <IconButton icon="trash" title="Delete Role" danger onClick={() => del(r)} />}</span>}>
                        <p className="muted text-sm">{r.permissions.length} permissions{r.key && ` · ${db.users.filter((u) => u.role === r.key).length} users`}</p>
                    </Card>
                ))}
            </div>
        </Page>
    );
}
