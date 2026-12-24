import { useState } from 'react';
import { add, commit, remove, save } from '../store.js';
import { addDays, currentMembership, dueOn, frequency, invoiceStatus, money, now, paidOn, planPrice, round, showDate, showDateTime, statusOf, today, totals } from '../rules.js';
import { invoicePdf, receiptPdf } from '../pdf.js';
import { ask, askDelete, attempt, Badge, Card, download, Facts, Form, go, Icon, IconButton, label, Link, Page, Person, Table, toast, useMe } from '../ui.jsx';

export const MODES = { cash: 'Cash', bank_transfer: 'Bank Transfer', credit_card: 'Credit Card', debit_card: 'Debit Card', cheque: 'Cheque', mobile_money: 'Mobile Money', others: 'Others' };
const STATES = ['paid', 'partially_paid', 'unpaid', 'cancelled'].map((s) => [s, label(s)]);
const range = (name, get) => [
    { label: `${name} From`, type: 'date', more: true, test: (r, v) => get(r).slice(0, 10) >= v },
    { label: `${name} To`, type: 'date', more: true, test: (r, v) => get(r).slice(0, 10) <= v },
];
const savePdf = (db, invoice) => download(`invoice-${invoice.number}.pdf`, invoicePdf(db, invoice), 'application/pdf');
const saveReceipt = (db, payment) => download(`receipt-${payment.id}.pdf`, receiptPdf(db, payment, MODES), 'application/pdf');

/** An invoice with payments is needed for the books, so it can only be cancelled. */
async function deleteInvoice(db, invoice, after) {
    if (db.payments.some((p) => p.invoiceId === invoice.id)) return toast('This invoice has payments. Delete them first, or cancel the invoice.', 'error');
    return askDelete('Are you sure you want to delete this invoice?', () => (remove('invoices', invoice.id), after?.()), 'Invoice deleted successfully.');
}

export function Invoices() {
    const { db, can } = useMe();
    const user = (r) => db.users.find((u) => u.id === r.userId);
    const rows = db.invoices.map((i) => ({ ...i, total: totals(i).total, owed: dueOn(db, i), state: invoiceStatus(db, i) }));
    const sum = (key) => money(db, rows.filter((r) => r.state !== 'cancelled').reduce((all, r) => all + r[key], 0));
    return (
        <Page title="Invoice Management" actions={can('add_invoice') && <Link to="/invoices/create" className="btn btn-primary">Add Invoice</Link>}>
            <div className="mb-4 grid gap-4 sm:grid-cols-2">{[['Total Amount', sum('total')], ['Due Amount', sum('owed')]].map(([name, value]) => <div key={name} className="card p-4"><span className="muted text-sm">{name}</span><b className="title block text-xl">{value}</b></div>)}</div>
            <Table
                rows={rows} search={(r) => `${r.number} INV-${r.number} ${user(r)?.name} ${user(r)?.email}`} empty="No invoices found." start={{ col: 4, desc: true }}
                filters={[{ label: 'All Statuses', options: STATES, test: (r, v) => r.state === v }, ...range('Invoice Date', (r) => r.date), ...range('Due Date', (r) => r.due)]}
                cols={[
                    { label: 'Invoice', show: (r) => <Link to={`/invoices/${r.id}`} className="font-medium text-blue-600 hover:underline dark:text-blue-400">INV-{r.number}</Link>, sort: (r) => r.id },
                    { label: 'Client', show: (r) => <Person user={user(r)} />, sort: (r) => user(r)?.name }, { label: 'Total', show: (r) => money(db, r.total), sort: (r) => r.total }, { label: 'Due Amount', show: (r) => money(db, r.owed), sort: (r) => r.owed },
                    { label: 'Invoice Date', show: (r) => <span className="whitespace-nowrap">{showDate(r.date)}</span>, sort: (r) => r.date }, { label: 'Due Date', show: (r) => <span className="whitespace-nowrap">{showDate(r.due)}</span>, sort: (r) => r.due }, { label: 'Status', show: (r) => <Badge status={r.state} />, sort: (r) => r.state },
                ]}
                actions={(r) => (
                    <>
                        <IconButton icon="eye" title="View Invoice" to={`/invoices/${r.id}`} />
                        {can('add_payment') && r.owed > 0 && <IconButton icon="card" title="Add Payment" to={`/payments/create?invoice=${r.id}`} />}
                        <IconButton icon="download" title="Download PDF" onClick={() => savePdf(db, r)} />
                        {can('edit_invoice') && r.state !== 'cancelled' && <IconButton icon="edit" title="Edit Invoice" to={`/invoices/${r.id}/edit`} />}
                        {can('delete_invoice') && <IconButton icon="trash" title="Delete Invoice" danger onClick={() => deleteInvoice(db, r)} />}
                    </>
                )}
            />
        </Page>
    );
}

const Totals = ({ db, sum, rate, paid }) => (
    <dl className="space-y-2 text-sm">
        {[['Sub Total', sum.sub], ...(sum.off ? [[`Discount${rate}`, -sum.off]] : []), ...sum.taxes.map((t) => [`${t.name} (${t.rate}%)`, t.amount])].map(([name, value]) => <div key={name} className="flex justify-between"><dt className="muted">{name}</dt><dd>{money(db, value)}</dd></div>)}
        <div className="title flex justify-between border-t border-gray-200 pt-2 text-base font-bold dark:border-gray-700"><dt>Total Amount</dt><dd>{money(db, sum.total)}</dd></div>
        {paid != null && <><div className="flex justify-between"><dt className="muted">Paid</dt><dd>{money(db, paid)}</dd></div><div className="flex justify-between font-semibold"><dt>Due Amount</dt><dd>{money(db, Math.max(0, round(sum.total - paid)))}</dd></div></>}
    </dl>
);

export function InvoiceView({ id }) {
    const { db, can } = useMe();
    const invoice = db.invoices.find((i) => i.id === id);
    if (!invoice) return <Page title="Invoice not found" back="/invoices" />;
    const user = db.users.find((u) => u.id === invoice.userId);
    const state = invoiceStatus(db, invoice);
    const payments = db.payments.filter((p) => p.invoiceId === id);
    const cancel = async () => (await ask({ text: 'Are you sure you want to cancel this invoice?', yes: 'Yes, cancel it!', danger: true })) && attempt(() => save('invoices', { id, cancelled: true }), 'Invoice cancelled.');
    return (
        <Page title="Invoice Details" back="/invoices">
            <div className="no-print mb-4 flex flex-wrap gap-2">
                {can('add_payment') && dueOn(db, invoice) > 0 && <Link to={`/payments/create?invoice=${id}`} className="btn btn-primary"><Icon name="card" />Proceed to Payment</Link>}
                <button className="btn btn-plain" onClick={() => toast(`Demo: no email leaves the browser. The live app would send this to ${user?.email ?? 'the member'}.`)}><Icon name="mail" />Send Invoice</button>
                <button className="btn btn-plain" onClick={() => savePdf(db, invoice)}><Icon name="download" />Download PDF</button>
                <button className="btn btn-plain" onClick={() => window.print()}><Icon name="print" />Print</button>
                {can('edit_invoice') && !invoice.cancelled && <Link to={`/invoices/${id}/edit`} className="btn btn-plain"><Icon name="edit" />Edit Invoice</Link>}
                {can('edit_invoice') && !invoice.cancelled && <button className="btn btn-plain text-red-600" onClick={cancel}>Cancel Invoice</button>}
            </div>
            <Card>
                <div className="mb-6 flex items-start justify-between"><div><h2 className="title text-xl font-bold">Invoice</h2><p className="muted">INV-{invoice.number}</p></div><Badge status={state} /></div>
                <div className="mb-6 grid gap-4 sm:grid-cols-2">
                    <div className="rounded-lg bg-gray-100 p-4 text-sm dark:bg-gray-700"><p className="muted">Billed From</p><b className="title">{db.gym.name}</b><p>{db.gym.address}</p><p className="muted mt-3">Issued On</p><p>{showDate(invoice.date)}</p></div>
                    <div className="rounded-lg bg-gray-100 p-4 text-sm dark:bg-gray-700 sm:text-right"><p className="muted">Billed To</p><b className="title">{user?.name ?? 'Deleted member'}</b><p>{[user?.address, user?.city, user?.state].filter(Boolean).join(', ')}</p><p className="muted mt-3">Due On</p><p>{showDate(invoice.due)}</p></div>
                </div>
                <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-100 text-left dark:bg-gray-700"><tr>{['#', 'Item Name', 'Quantity', 'Unit Cost', 'Total'].map((h, i) => <th key={h} className={`px-4 py-3 ${i > 1 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                        <tbody>{invoice.items.map((item, i) => <tr key={i} className="border-t border-gray-200 dark:border-gray-700"><td className="px-4 py-3">{i + 1}</td><td className="px-4 py-3"><span className="title">{item.name}</span><span className="muted block text-xs">{item.description}{item.taxes.length > 0 && ` Tax: ${item.taxes.map((t) => t.name).join(', ')}`}</span></td><td className="px-4 py-3 text-right">{item.quantity}</td><td className="px-4 py-3 text-right">{money(db, item.price)}</td><td className="px-4 py-3 text-right">{money(db, item.quantity * item.price)}</td></tr>)}</tbody>
                    </table>
                </div>
                <div className="mt-6 grid gap-6 sm:grid-cols-2">
                    <div>
                        {invoice.notes && <><h3 className="title font-semibold">Notes</h3><p className="mb-4 whitespace-pre-line text-sm">{invoice.notes}</p></>}
                        {payments.length > 0 && <><h3 className="title mb-1 font-semibold">Linked Payments</h3><ul className="space-y-1 text-sm">{payments.map((p) => <li key={p.id} className="flex justify-between gap-2"><Link to={`/payments/${p.id}`} className="text-blue-600 hover:underline dark:text-blue-400">{showDate(p.date)} · {MODES[p.mode]}</Link><span>{money(db, p.amount)} <Badge status={p.status} /></span></li>)}</ul></>}
                    </div>
                    <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-700"><h3 className="title mb-3 font-semibold">Invoice Summary</h3><Totals db={db} sum={totals(invoice)} paid={paidOn(db, invoice)} rate={invoice.discountType === '%' ? ` (${invoice.discount}%)` : ''} /></div>
                </div>
            </Card>
        </Page>
    );
}

export const memberOptions = (db) => db.users.filter((u) => u.role === 'member').sort((a, b) => a.name.localeCompare(b.name)).map((u) => [u.id, `${u.name} (${u.email})`]);

export function InvoiceForm({ id, query }) {
    const { db } = useMe();
    const old = db.invoices.find((i) => i.id === id);
    const [cash, setCash] = useState({ on: false, amount: '', mode: 'cash' });
    if (id && (!old || old.cancelled)) return <Page title="Invoice not found" back="/invoices" />;
    const nextNumber = String(db.invoices.reduce((max, i) => Math.max(max, i.id), 0) + 1).padStart(3, '0');
    const clean = (v) => ({ ...v, discount: Number(v.discount) || 0, items: v.items.map((item) => ({ ...item, quantity: Number(item.quantity) || 0, price: Number(item.price) || 0 })) });

    const saveIt = (values) => {
        const v = clean(values);
        const sum = totals(v);
        if (v.due < v.date) return { due: 'The due date must be after or equal to the invoice date.' };
        if (db.invoices.some((i) => i.id !== id && i.number === v.number)) return { number: 'This invoice number is already used.' };
        if (!v.items.length) return { form: 'Add at least one item.' };
        if (v.items.some((i) => !i.name.trim() || !(i.quantity > 0) || !Number.isInteger(i.quantity) || i.price < 0)) return { form: 'Every item needs a name, a whole quantity of at least 1 and a price.' };
        if (sum.off > sum.sub) return { form: 'Discount is more than subtotal.' };
        if (old && paidOn(db, old) > sum.total) return { form: `Members have already paid ${money(db, paidOn(db, old))} on this invoice, so the total cannot be lower.` };
        const amount = Number(cash.amount);
        if (cash.on && !(amount > 0 && amount <= sum.total)) return { form: `The amount received must be between 0.01 and ${money(db, sum.total)}.` };
        const saved = attempt(() => commit((draft) => {
            const row = { ...v, userId: Number(v.userId) };
            const invoice = old ? Object.assign(draft.invoices.find((i) => i.id === id), row) : add(draft, 'invoices', { userMembershipId: null, cancelled: false, ...row });
            if (cash.on) add(draft, 'payments', { userId: invoice.userId, invoiceId: invoice.id, amount: round(amount), date: now(), mode: cash.mode, transaction: '', status: 'completed', remarks: '' });
            return invoice;
        }), `Invoice ${old ? 'updated' : 'created'} successfully.`);
        if (saved) go(`/invoices/${saved.id}`);
        return {};
    };
    return (
        <Page title={old ? 'Edit Invoice' : 'Create Invoice'} back="/invoices">
            <Card>
                <Form
                    start={old ?? { userId: Number(query.get('member')) || '', number: nextNumber, date: today(), due: addDays(today(), 7), discountType: '%', discount: 0, notes: '', items: [] }} submit={old ? 'Update Invoice' : 'Save Invoice'} onSave={saveIt}
                    fields={[
                        { name: 'userId', label: 'Member', type: 'select', required: true, placeholder: 'Select a member...', options: memberOptions(db) }, { name: 'number', label: 'Invoice Number', required: true, maxLength: 20 },
                        { name: 'date', label: 'Invoice Date', type: 'date', required: true }, { name: 'due', label: 'Due Date', type: 'date', required: true },
                    ]}
                >
                    {(v, set) => {
                        const user = db.users.find((u) => u.id === Number(v.userId));
                        const um = user && currentMembership(db, user.id);
                        const put = (i, patch) => set({ items: v.items.map((item, k) => (k === i ? { ...item, ...patch } : item)) });
                        const addItem = (item) => set({ items: [...v.items, { description: '', quantity: 1, taxes: [], ...item }] });
                        const pickProduct = (value) => {
                            if (value === 'plan') return addItem({ kind: 'membership', name: `${db.plans.find((p) => p.id === um.planId).name} (${frequency(um.frequencyId).name})`, price: planPrice(db, um.planId, um.frequencyId) });
                            const p = db.products.find((one) => one.id === Number(value));
                            return p && addItem({ kind: 'product', productId: p.id, name: p.name, price: p.price, taxes: db.taxes.filter((t) => p.taxIds.includes(t.id)) });
                        };
                        const sum = totals(clean(v));
                        return (
                            <>
                                {user && <p className="mt-3 rounded-md bg-gray-100 p-3 text-sm dark:bg-gray-700">{user.phone} · {um ? <>{db.plans.find((p) => p.id === um.planId)?.name} <Badge status={statusOf(um)} /></> : 'No membership'}</p>}
                                <div className="mb-2 mt-6 flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="title font-semibold">Invoice Items</h3>
                                    <span className="flex flex-wrap gap-2">
                                        <select className="!w-auto" aria-label="Add Product" value="" onChange={(e) => pickProduct(e.target.value)}><option value="">+ Add Product</option>{um && <option value="plan">Membership of this member</option>}{db.products.map((p) => <option key={p.id} value={p.id}>{p.name} ({money(db, p.price)})</option>)}</select>
                                        <button type="button" className="btn btn-plain" onClick={() => addItem({ kind: 'custom', name: '', price: '' })}>Add Custom Item</button>
                                    </span>
                                </div>
                                <div className="space-y-3">
                                    {v.items.map((item, i) => (
                                        <div key={i} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                                            <div className="grid items-end gap-2 sm:grid-cols-[1fr_90px_130px_120px_40px]">
                                                <label className="text-xs">Item Name<input type="text" value={item.name} onChange={(e) => put(i, { name: e.target.value })} /></label>
                                                <label className="text-xs">Quantity<input type="number" min="1" value={item.quantity} onChange={(e) => put(i, { quantity: e.target.value })} /></label>
                                                <label className="text-xs">Unit Price<input type="number" min="0" step="any" value={item.price} onChange={(e) => put(i, { price: e.target.value })} /></label>
                                                <b className="title py-2 text-right text-sm">{money(db, (Number(item.quantity) || 0) * (Number(item.price) || 0))}</b>
                                                <IconButton icon="trash" title="Remove item" danger onClick={() => set({ items: v.items.filter((_, k) => k !== i) })} />
                                            </div>
                                            <input type="text" className="mt-2" aria-label="Description" placeholder="Enter Description (optional)" value={item.description} onChange={(e) => put(i, { description: e.target.value })} />
                                            <div className="mt-2 flex flex-wrap gap-3 text-xs">
                                                {/* A tax that was changed or deleted later stays on the invoice as it was. */}
                                                {[...item.taxes, ...db.taxes.filter((t) => !item.taxes.some((one) => one.id === t.id))].sort((a, b) => a.id - b.id).map((t) => {
                                                    const on = item.taxes.some((one) => one.id === t.id);
                                                    return <label key={t.id} className="flex items-center gap-1"><input type="checkbox" checked={on} onChange={() => put(i, { taxes: on ? item.taxes.filter((one) => one.id !== t.id) : [...item.taxes, { id: t.id, name: t.name, rate: t.rate }] })} />{t.name} ({t.rate}%)</label>;
                                                })}
                                            </div>
                                        </div>
                                    ))}
                                    {!v.items.length && <p className="muted text-sm">No items yet. Add a product or a custom item.</p>}
                                </div>
                                <div className="mt-6 grid gap-6 sm:grid-cols-2">
                                    <div className="space-y-4">
                                        <label className="block text-sm font-medium">Notes<textarea rows="3" placeholder="Additional notes or payment instructions..." value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
                                        {!old && (
                                            <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                                                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={cash.on} onChange={(e) => setCash({ ...cash, on: e.target.checked, amount: e.target.checked ? sum.total : '' })} />I have received the payment</label>
                                                {cash.on && <div className="mt-3 grid grid-cols-2 gap-2"><label className="text-xs">Amount Received<input type="number" min="0" step="any" value={cash.amount} onChange={(e) => setCash({ ...cash, amount: e.target.value })} /></label><label className="text-xs">Payment Mode<select value={cash.mode} onChange={(e) => setCash({ ...cash, mode: e.target.value })}>{Object.entries(MODES).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label></div>}
                                            </div>
                                        )}
                                    </div>
                                    <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                                        <h3 className="title mb-3 font-semibold">Invoice Summary</h3>
                                        <div className="mb-3 flex items-center gap-2 text-sm"><span className="muted">Discount</span><input type="number" min="0" step="any" aria-label="Discount" value={v.discount} onChange={(e) => set({ discount: e.target.value })} /><select className="!w-auto" aria-label="Discount type" value={v.discountType} onChange={(e) => set({ discountType: e.target.value })}><option value="%">Percentage</option><option value="fixed">Fixed Amount</option></select></div>
                                        <Totals db={db} sum={sum} rate="" />
                                        {sum.off > sum.sub && <p className="mt-2 text-xs text-red-600">* Discount is more than subtotal</p>}
                                    </div>
                                </div>
                            </>
                        );
                    }}
                </Form>
            </Card>
        </Page>
    );
}

export function Payments() {
    const { db, can } = useMe();
    const user = (r) => db.users.find((u) => u.id === r.userId);
    const invoice = (r) => db.invoices.find((i) => i.id === r.invoiceId);
    return (
        <Page title="Payment Management" actions={can('add_payment') && <Link to="/payments/create" className="btn btn-primary">Add Payment</Link>}>
            <Table
                rows={db.payments} search={(r) => `${user(r)?.name} ${user(r)?.email} ${r.transaction} ${invoice(r)?.number}`} empty="No payments found." start={{ col: 3, desc: true }}
                filters={[{ label: 'All Payment Modes', options: Object.entries(MODES), test: (r, v) => r.mode === v }, { label: 'All Statuses', options: [['completed', 'Completed'], ['pending', 'Pending'], ['refunded', 'Refunded']], test: (r, v) => r.status === v }, ...range('Payment Date', (r) => r.date)]}
                cols={[
                    { label: 'Client', show: (r) => (r.userId ? <Person user={user(r)} /> : '-'), sort: (r) => user(r)?.name }, { label: 'Invoice', show: (r) => (invoice(r) ? <Link to={`/invoices/${r.invoiceId}`} className="text-blue-600 hover:underline dark:text-blue-400">INV-{invoice(r).number}</Link> : '-') },
                    { label: 'Amount', show: (r) => <b className="title">{money(db, r.amount)}</b>, sort: (r) => r.amount }, { label: 'Payment Date', show: (r) => showDateTime(r.date), sort: (r) => r.date },
                    { label: 'Payment Mode', show: (r) => MODES[r.mode] }, { label: 'Transaction ID', show: (r) => r.transaction || '-' }, { label: 'Status', show: (r) => <Badge status={r.status} /> },
                ]}
                actions={(r) => (
                    <>
                        <IconButton icon="eye" title="View Payment" to={`/payments/${r.id}`} />
                        {can('download_payment_receipt') && <IconButton icon="download" title="Download Receipt" onClick={() => saveReceipt(db, r)} />}
                        {can('edit_payment') && <IconButton icon="edit" title="Edit Payment" to={`/payments/${r.id}/edit`} />}
                        {can('delete_payment') && <IconButton icon="trash" title="Delete Payment" danger onClick={() => askDelete('Are you sure you want to delete this payment?', () => remove('payments', r.id), 'Payment deleted successfully.')} />}
                    </>
                )}
            />
        </Page>
    );
}

export function PaymentForm({ id, query }) {
    const { db } = useMe();
    const old = db.payments.find((p) => p.id === id);
    if (id && !old) return <Page title="Payment not found" back="/payments" />;
    // What can still be paid. The payment being edited does not count.
    const left = (invoice) => round(dueOn(db, invoice) + (old?.invoiceId === invoice.id && old.status === 'completed' ? old.amount : 0));
    const chosen = db.invoices.find((i) => i.id === Number(query.get('invoice')) && dueOn(db, i) > 0);
    const start = old ?? { userId: chosen?.userId ?? '', invoiceId: chosen?.id ?? '', amount: chosen ? left(chosen) : '', date: now(), mode: '', transaction: '', status: 'completed', remarks: '' };
    const find = (value) => db.invoices.find((i) => i.id === Number(value));
    const check = (v) => {
        const invoice = find(v.invoiceId);
        if (v.date > now()) return { date: 'The payment date cannot be in the future.' };
        if (invoice && v.status === 'completed' && v.amount > left(invoice)) return { amount: `Only ${money(db, left(invoice))} is due on this invoice.` };
        if (v.transaction && db.payments.some((p) => p.id !== id && p.transaction === v.transaction)) return { transaction: 'This transaction number is already used.' };
        return {};
    };
    return (
        <Page title={old ? 'Edit Payment' : 'Add Payment'} back="/payments">
            <Card>
                <Form
                    start={start} check={check} submit={old ? 'Update Payment' : 'Save Payment'}
                    fields={(v) => {
                        const open = db.invoices.filter((i) => !i.cancelled && (left(i) > 0 || i.id === old?.invoiceId) && (!v.userId || i.userId === Number(v.userId)));
                        return [
                            { name: 'userId', label: 'Member (Optional)', type: 'select', placeholder: 'Select a member...', options: memberOptions(db), also: () => ({ invoiceId: '' }) },
                            { name: 'invoiceId', label: 'Invoice Number (Optional)', type: 'select', placeholder: 'Select an invoice...', options: open.map((i) => [i.id, `INV-${i.number} · Due: ${money(db, left(i))}`]), also: (value) => (find(value) ? { userId: find(value).userId, amount: left(find(value)) } : {}) },
                            { name: 'amount', label: 'Amount', type: 'number', required: true, min: 0.01 }, { name: 'date', label: 'Payment Date', type: 'datetime-local', required: true },
                            { name: 'mode', label: 'Payment Mode', type: 'select', required: true, placeholder: 'Select payment mode...', options: Object.entries(MODES) }, { name: 'transaction', label: 'Transaction Number', placeholder: 'Enter transaction number' },
                            { name: 'status', label: 'Status', type: 'select', required: true, options: [['completed', 'Completed'], ['pending', 'Pending'], ['refunded', 'Refunded']] }, { name: 'remarks', label: 'Remarks', type: 'textarea' },
                        ];
                    }}
                    onSave={(v) => {
                        const saved = attempt(() => save('payments', { ...v, amount: round(v.amount), userId: Number(v.userId) || null, invoiceId: Number(v.invoiceId) || null }), `Payment ${old ? 'updated' : 'recorded'} successfully.`);
                        if (saved) go(`/payments/${saved.id}`);
                        return {};
                    }}
                />
            </Card>
        </Page>
    );
}

export function PaymentView({ id }) {
    const { db, can } = useMe();
    const p = db.payments.find((one) => one.id === id);
    if (!p) return <Page title="Payment not found" back="/payments" />;
    const invoice = db.invoices.find((i) => i.id === p.invoiceId);
    const user = db.users.find((u) => u.id === p.userId);
    return (
        <Page title="Payment Details" back="/payments" actions={<>{can('download_payment_receipt') && <button className="btn btn-primary" onClick={() => saveReceipt(db, p)}><Icon name="download" />Download Receipt</button>}{can('edit_payment') && <Link to={`/payments/${id}/edit`} className="btn btn-plain">Edit Payment</Link>}</>}>
            <Card>
                <div className="mb-6 flex items-center justify-between"><div><p className="muted text-sm">Payment Amount</p><p className="title text-2xl font-bold">{money(db, p.amount)}</p></div><Badge status={p.status} /></div>
                <Facts rows={[['Payment ID', p.id], ['Client', user?.name], ['Payment Date', showDateTime(p.date)], ['Payment Mode', MODES[p.mode]], ['Transaction ID', p.transaction], ['Invoice', invoice && <Link to={`/invoices/${invoice.id}`} className="text-blue-600 hover:underline dark:text-blue-400">INV-{invoice.number}</Link>], ['Remarks', p.remarks]]} />
            </Card>
        </Page>
    );
}
