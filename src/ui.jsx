import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { db as current, useDb } from './store.js';
import icons from './data/icons.json';
import { qrPath, qrSize } from './qr.js';

/* Addresses: everything after # so the site needs no server rules. */

const hash = () => window.location.hash.slice(1) || '/dashboard';
const onHash = (run) => {
    window.addEventListener('hashchange', run);
    return () => window.removeEventListener('hashchange', run);
};
export const useAddress = () => useSyncExternalStore(onHash, hash);
export const go = (to) => {
    window.location.hash = to;
};
export const Link = ({ to, ...rest }) => <a href={`#${to}`} {...rest} />;

/* Who is looking */

export function useMe() {
    const db = useDb();
    const role = db.roles.find((r) => r.id === db.session.roleId) ?? db.roles[0];
    const me = db.users.find((u) => u.role === role.key) ?? db.users.find((u) => u.role === 'staff') ?? db.users[0];
    return { db, role, me, can: (permission) => !permission || role.permissions.includes(permission) };
}

/* Icons */

const LINES = {
    eye: 'M1 8s2.5-4.5 7-4.5S15 8 15 8s-2.5 4.5-7 4.5S1 8 1 8Zm7 2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
    edit: 'M11 2.5 13.5 5 6 12.5l-3 .5.5-3ZM2 15h12', trash: 'M2.5 4h11M6 4V2.5h4V4M4 4l.7 10h6.6L12 4M6.6 6.5v5M9.4 6.5v5',
    down: 'm4 6 4 4 4-4', left: 'm10 3-5 5 5 5', right: 'm6 3 5 5-5 5', close: 'm3.5 3.5 9 9m0-9-9 9', plus: 'M8 3v10M3 8h10', check: 'm3 8.5 3.5 3.5L13 4.5',
    menu: 'M2 4h12M2 8h12M2 12h12', search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10Zm3.6-1.4L14.5 14.5', download: 'M8 2v8m-3-3 3 3 3-3M2.5 13.5h11', print: 'M4 6V2h8v4M4 11H2V6h12v5h-2M4 9h8v5H4Z',
    mail: 'M1.5 3.5h13v9h-13Zm0 .5L8 9l6.5-5', calendar: 'M2 3.5h12v11H2ZM2 6.5h12M5 1.5v3M11 1.5v3', key: 'M6 13a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm2.5-6L14 1.5M11 4.5l2 2',
    sun: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M13 3l-1 1M4 12l-1 1', moon: 'M13.5 9.5A6 6 0 0 1 6.5 2.5a6 6 0 1 0 7 7Z',
    qr: 'M2 2h4v4H2ZM10 2h4v4h-4ZM2 10h4v4H2ZM10 10h1.5v1.5H10ZM12.5 12.5H14V14h-1.5ZM10 14h.01M14 10h.01', card: 'M1.5 3.5h13v9h-13ZM1.5 6.5h13', reset: 'M3 8a5 5 0 1 0 1.5-3.5L3 6M3 2.5V6h3.5', copy: 'M5 5h9v9H5ZM11 5V2H2v9h3',
};
export const Icon = ({ name, size = 16, className = '' }) =>
    icons[name] ? (
        <span className={`inline-flex shrink-0 ${className}`} dangerouslySetInnerHTML={{ __html: icons[name] }} />
    ) : (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
            <path d={LINES[name]} />
        </svg>
    );

/* Messages and questions on top of the page */

let popups = { toasts: [], question: null };
const popupListeners = new Set();
const setPopups = (next) => {
    popups = { ...popups, ...next };
    popupListeners.forEach((run) => run());
};
export function toast(text, kind = 'success') {
    const id = Math.random();
    setPopups({ toasts: [...popups.toasts, { id, text, kind }] });
    setTimeout(() => setPopups({ toasts: popups.toasts.filter((one) => one.id !== id) }), 3500);
}
export const ask = (question) => new Promise((resolve) => setPopups({ question: { ...question, resolve } }));
/** Runs an action and shows what went wrong, such as a full browser storage. */
export function attempt(run, done) {
    try {
        const result = run();
        if (done) toast(done);
        return result ?? true;
    } catch (error) {
        toast(error.message, 'error');
        return false;
    }
}
export async function askDelete(text, run, done) {
    if (await ask({ text, yes: 'Yes, delete it!', danger: true })) attempt(run, done);
}
export function Popups() {
    const { toasts, question } = useSyncExternalStore((run) => (popupListeners.add(run), () => popupListeners.delete(run)), () => popups);
    const answer = (value) => {
        question.resolve(value);
        setPopups({ question: null });
    };
    return (
        <>
            <div className="no-print fixed right-4 top-4 z-[70] space-y-2" role="status">
                {toasts.map(({ id, text, kind }) => (
                    <div key={id} className={`max-w-sm rounded-md px-4 py-3 text-sm font-medium text-white shadow-lg ${kind === 'error' ? 'bg-red-600' : 'bg-green-600'}`}>{text}</div>
                ))}
            </div>
            {question && (
                <Modal title={question.title ?? 'Are you sure?'} onClose={() => answer(false)} small>
                    <p className="text-sm">{question.text}</p>
                    <div className="mt-6 flex justify-end gap-2">
                        <button className="btn btn-plain" onClick={() => answer(false)}>Cancel</button>
                        <button className={`btn ${question.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => answer(true)} autoFocus>{question.yes ?? 'Yes'}</button>
                    </div>
                </Modal>
            )}
        </>
    );
}

export function Modal({ title, onClose, children, small, wide }) {
    useEffect(() => {
        const key = (event) => event.key === 'Escape' && onClose();
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    });
    return (
        <div className="fixed inset-0 z-[60] overflow-y-auto bg-black/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div role="dialog" aria-modal="true" aria-label={title} className={`card mx-auto my-8 p-6 ${small ? 'max-w-md' : wide ? 'max-w-4xl' : 'max-w-2xl'}`}>
                <div className="mb-4 flex items-start justify-between gap-4">
                    <h2 className="title text-lg font-semibold">{title}</h2>
                    <button onClick={onClose} aria-label="Close" className="muted p-1 hover:text-gray-900 dark:hover:text-white"><Icon name="close" /></button>
                </div>
                {children}
            </div>
        </div>
    );
}

/* Blocks */

export const Page = ({ title, back, backText = 'Back to List', actions, note, children }) => (
    <div className="mx-auto max-w-screen-2xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
                <h1 className="title text-xl font-bold">{title}</h1>
                {note && <p className="muted mt-1 text-sm">{note}</p>}
            </div>
            <div className="no-print flex flex-wrap gap-2">
                {actions}
                {back && <Link to={back} className="btn btn-dark">{backText}</Link>}
            </div>
        </div>
        {children}
    </div>
);
export const Card = ({ title, action, children, className = '' }) => (
    <section className={`card p-5 ${className}`}>
        {(title || action) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="title text-lg font-semibold">{title}</h2>
                {action}
            </div>
        )}
        {children}
    </section>
);
const COLORS = {
    green: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200', red: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    yellow: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200', blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
    gray: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
};
const STATUS = { active: 'green', paid: 'green', completed: 'green', expired: 'red', unpaid: 'red', failed: 'red', cancelled: 'gray', inactive: 'gray', refunded: 'gray', upcoming: 'blue', partially_paid: 'yellow', pending: 'yellow' };
export const label = (text) => text.split('_').map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
export const Badge = ({ status, color, children }) => (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${COLORS[color ?? STATUS[status] ?? 'gray']}`}>{children ?? label(status)}</span>
);
export const photoOf = (user) => user?.photo || `./images/${user?.gender === 'female' ? 'female' : user?.gender === 'male' ? 'male' : 'avatar'}.svg`;
export const Avatar = ({ user, size = 44 }) => <img src={photoOf(user)} alt="" width={size} height={size} style={{ width: size, height: size }} className="shrink-0 rounded-full border border-gray-200 object-cover dark:border-gray-600" />;
export const Person = ({ user, to }) => {
    if (!user) return <span className="muted">Deleted</span>;
    const name = <span className="title block font-medium">{user.name}</span>;
    return (
        <span className="flex items-center gap-3">
            <Avatar user={user} />
            <span>{to ? <Link to={to} className="hover:underline">{name}</Link> : name}<span className="muted block text-xs">{user.email}</span></span>
        </span>
    );
};
export const Facts = ({ rows }) => (
    <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {rows.map(([name, value]) => (
            <div key={name}><dt className="muted text-sm">{name}</dt><dd className="title mt-0.5 break-words text-sm">{value || value === 0 ? value : '-'}</dd></div>
        ))}
    </dl>
);
export const Empty = ({ children }) => <p className="muted rounded-lg border-2 border-dashed border-gray-300 p-8 text-center text-sm dark:border-gray-600">{children}</p>;
export const IconButton = ({ icon, title, to, danger, ...rest }) => {
    const props = { title, 'aria-label': title, className: `inline-flex p-1.5 ${danger ? 'text-red-600 hover:text-red-800' : 'text-gray-600 hover:text-blue-600 dark:text-gray-300'}`, ...rest };
    return to ? <Link to={to} {...props}><Icon name={icon} /></Link> : <button type="button" {...props}><Icon name={icon} /></button>;
};
export const Tabs = ({ tabs, value, onChange }) => (
    <div role="tablist" className="mb-6 flex gap-6 overflow-x-auto border-b border-gray-200 dark:border-gray-700">
        {tabs.map((tab) => (
            <button key={tab} role="tab" aria-selected={tab === value} onClick={() => onChange(tab)} className={`whitespace-nowrap border-b-2 pb-3 text-sm font-medium ${tab === value ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400' : 'muted border-transparent hover:text-gray-800'}`}>{tab}</button>
        ))}
    </div>
);
export const QrCode = ({ text, size = 170 }) => {
    const side = qrSize(text);
    return <svg width={size} height={size} viewBox={`0 0 ${side} ${side}`} shapeRendering="crispEdges" role="img" aria-label="QR code" className="bg-white"><path d={qrPath(text)} fill="#000" /></svg>;
};

/* Lists */

/**
 * cols: { label, show(row), sort(row) }, filters: { label, options: [[value, text]], test(row, value) } or { label, type: 'date', test }.
 */
export function Table({ rows, cols, search, filters = [], actions, empty = 'No records found.', start, perPage: size = 10, onRows }) {
    const [q, setQ] = useState('');
    const [chosen, setChosen] = useState({});
    const [order, setOrder] = useState(start ?? null);
    const [page, setPage] = useState(1);
    const [perPage, setPerPage] = useState(size);
    const [more, setMore] = useState(false);
    const extra = filters.filter((f) => f.more);

    const found = useMemo(() => {
        const words = q.trim().toLowerCase();
        let out = rows.filter((row) => (!words || search(row).toLowerCase().includes(words)) && filters.every((f, i) => !chosen[i] || f.test(row, chosen[i])));
        const sort = order && cols[order.col]?.sort;
        if (sort) {
            out = [...out].sort((a, b) => {
                const [x, y] = [sort(a) ?? '', sort(b) ?? ''];
                return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * (order.desc ? -1 : 1);
            });
        }
        return out;
    }, [rows, q, chosen, order]);
    useEffect(() => void onRows?.(found), [found]);

    const pages = Math.max(1, Math.ceil(found.length / perPage));
    const at = Math.min(page, pages);
    const shown = found.slice((at - 1) * perPage, at * perPage);
    const change = (run) => {
        run();
        setPage(1);
    };
    const control = (f) => {
        const i = filters.indexOf(f);
        const set = (e) => change(() => setChosen({ ...chosen, [i]: e.target.value }));
        return (
            <label key={f.label} className="block text-xs">
                {f.type === 'date' && <span className="muted mb-1 block">{f.label}</span>}
                {f.type === 'date' ? (
                    <input type="date" value={chosen[i] ?? ''} onChange={set} aria-label={f.label} />
                ) : (
                    <select value={chosen[i] ?? ''} onChange={set} aria-label={f.label}>
                        <option value="">{f.label}</option>
                        {f.options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                    </select>
                )}
            </label>
        );
    };
    return (
        <div className="card p-5">
            {(search || filters.length > 0) && (
                <div className="no-print mb-5 space-y-3 border-b border-gray-200 pb-5 dark:border-gray-700">
                    <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {search && <input type="search" placeholder="Search" aria-label="Search" value={q} onChange={(e) => change(() => setQ(e.target.value))} />}
                        {filters.filter((f) => !f.more).map(control)}
                        <div className="flex gap-2">
                            {extra.length > 0 && <button className="btn bg-indigo-500 text-white hover:bg-indigo-600" onClick={() => setMore(!more)}>{more ? 'Hide Filters' : 'More Filters'}</button>}
                            {(q || Object.values(chosen).some(Boolean)) && <button className="btn btn-plain" onClick={() => change(() => (setQ(''), setChosen({})))}>Clear Filters</button>}
                        </div>
                    </div>
                    {more && <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">{extra.map(control)}</div>}
                </div>
            )}
            <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
                <table className="w-full text-left text-sm">
                    <thead className="bg-gray-100 dark:bg-gray-700">
                        <tr>
                            {cols.map((col, i) => (
                                <th key={col.label} className="whitespace-nowrap px-4 py-3 font-semibold text-gray-600 dark:text-gray-200">
                                    {col.sort ? (
                                        <button className="font-semibold" onClick={() => setOrder({ col: i, desc: order?.col === i ? !order.desc : false })}>{col.label} {order?.col === i ? (order.desc ? '↓' : '↑') : ''}</button>
                                    ) : col.label}
                                </th>
                            ))}
                            {actions && <th className="no-print px-4 py-3 font-semibold text-gray-600 dark:text-gray-200">Actions</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {shown.map((row) => (
                            <tr key={row.id} className="border-t border-gray-200 dark:border-gray-700">
                                {cols.map((col) => <td key={col.label} className="px-4 py-3">{col.show(row)}</td>)}
                                {actions && <td className="no-print whitespace-nowrap px-4 py-3">{actions(row)}</td>}
                            </tr>
                        ))}
                        {!shown.length && <tr><td colSpan={cols.length + 1} className="muted px-4 py-10 text-center">{empty}</td></tr>}
                    </tbody>
                </table>
            </div>
            <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                <span className="muted">Showing {found.length ? (at - 1) * perPage + 1 : 0} to {Math.min(at * perPage, found.length)} of {found.length} results</span>
                <span className="flex items-center gap-2">
                    <select className="!w-auto" aria-label="Rows per page" value={perPage} onChange={(e) => change(() => setPerPage(Number(e.target.value)))}>{[5, 10, 25, 50].map((n) => <option key={n}>{n}</option>)}</select>
                    <button className="btn btn-plain" disabled={at <= 1} onClick={() => setPage(at - 1)} aria-label="Previous page"><Icon name="left" /></button>
                    <span>{at} / {pages}</span>
                    <button className="btn btn-plain" disabled={at >= pages} onClick={() => setPage(at + 1)} aria-label="Next page"><Icon name="right" /></button>
                </span>
            </div>
        </div>
    );
}

/* Forms */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function problem(field, value) {
    const blank = value === '' || value == null || (Array.isArray(value) && !value.length);
    if (blank) return field.required ? `The ${field.label.toLowerCase()} field is required.` : null;
    if (field.type === 'email' && !EMAIL.test(value)) return 'Enter a valid email address.';
    if (field.type === 'tel' && !/^[\d\s\-+()]{10,20}$/.test(value)) return 'Enter a phone number of 10 to 20 digits.';
    if (field.type === 'url' && !/^https?:\/\/[^\s]+\.[^\s]+$/.test(value)) return 'Enter a full address, such as https://example.com.';
    if (field.type === 'number') {
        if (!Number.isFinite(Number(value))) return 'Enter a number.';
        if (field.min != null && Number(value) < field.min) return `Must be at least ${field.min}.`;
        if (field.max != null && Number(value) > field.max) return `Must be at most ${field.max}.`;
        if (field.whole && !Number.isInteger(Number(value))) return 'Enter a whole number.';
    } else if (typeof value === 'string') {
        if (field.minLength && value.trim().length < field.minLength) return `Must be at least ${field.minLength} characters.`;
        if (value.length > (field.maxLength ?? (field.type === 'textarea' ? 2000 : 255))) return 'This text is too long.';
    }
    return null;
}

export function Input({ field, value, onChange, error }) {
    const { type = 'text', options } = field;
    const id = `f-${field.name}`;
    const shared = { id, value: value ?? '', onChange: (e) => onChange(e.target.value), 'aria-invalid': Boolean(error), placeholder: field.placeholder };
    let control;
    if (type === 'select') {
        control = (
            <select {...shared}>
                <option value="">{field.placeholder ?? `Select ${field.label}`}</option>
                {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
            </select>
        );
    } else if (type === 'textarea') control = <textarea rows={field.rows ?? 3} {...shared} />;
    else if (type === 'checks') {
        const list = value ?? [];
        control = (
            <div className="grid gap-2 rounded-md border border-gray-300 p-3 dark:border-gray-600 sm:grid-cols-2">
                {options.map(([key, text]) => (
                    <label key={key} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={list.includes(key)} onChange={() => onChange(list.includes(key) ? list.filter((one) => one !== key) : [...list, key])} />{text}
                    </label>
                ))}
                {!options.length && <span className="muted text-sm">Nothing to choose yet.</span>}
            </div>
        );
    } else if (type === 'check') {
        return <label className="flex items-center gap-2 self-end py-2 text-sm font-medium"><input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />{field.label}</label>;
    } else if (type === 'image') control = <ImagePick value={value} onChange={onChange} round={field.round} />;
    else control = <input type={type} step={field.step ?? (type === 'number' ? 'any' : undefined)} min={field.min} max={field.max} autoComplete="off" {...shared} />;
    return (
        <div className={field.wide || ['textarea', 'checks', 'image'].includes(type) ? 'sm:col-span-2' : ''}>
            <label htmlFor={id} className="mb-1 block text-sm font-medium">{field.label}{field.required && <span className="text-red-600"> *</span>}</label>
            {control}
            {field.hint && <p className="muted mt-1 text-xs">{field.hint}</p>}
            {error && <p className="mt-1 text-xs text-red-600" role="alert">{error}</p>}
        </div>
    );
}

/** `check(values)` returns extra errors by field name. `onSave(values, button)` may return them as well. */
export function Form({ fields, start = {}, check, onSave, onCancel, submit = 'Save', others = [], children }) {
    const [values, setValues] = useState(start);
    const [errors, setErrors] = useState({});
    const box = useRef(null);
    const set = (patch) => setValues((old) => ({ ...old, ...(typeof patch === 'function' ? patch(old) : patch) }));
    const shown = typeof fields === 'function' ? fields(values, set) : fields;
    const send = (button) => {
        const out = {};
        const clean = { ...values };
        shown.filter((f) => f.name).forEach((f) => {
            const value = values[f.name];
            const wrong = problem(f, value);
            if (wrong) out[f.name] = wrong;
            clean[f.name] = f.type === 'number' ? (value === '' || value == null ? '' : Number(value)) : typeof value === 'string' && f.type !== 'password' ? value.trim() : value;
        });
        const all = Object.keys(out).length ? out : check?.(clean) || {};
        const bad = Object.keys(all).length ? all : onSave(clean, button) || {};
        setErrors(typeof bad === 'object' ? bad : {});
        if (typeof bad === 'object' && Object.keys(bad).length) setTimeout(() => box.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    };
    return (
        <form ref={box} noValidate onSubmit={(e) => (e.preventDefault(), send())}>
            <div className="grid gap-4 sm:grid-cols-2">
                {shown.map((f) =>
                    f.heading ? <h3 key={f.heading} className="title mt-2 font-semibold sm:col-span-2">{f.heading}</h3> : f.node ? <div key={f.key} className="sm:col-span-2">{f.node}</div> : (
                        <Input key={f.name} field={f} value={values[f.name]} error={errors[f.name]} onChange={(value) => set({ [f.name]: value, ...f.also?.(value, values) })} />
                    ),
                )}
            </div>
            {children?.(values, set)}
            {errors.form && <p role="alert" className="mt-4 rounded-md bg-red-100 p-3 text-sm text-red-800">{errors.form}</p>}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
                {onCancel && <button type="button" className="btn btn-plain" onClick={onCancel}>Cancel</button>}
                {others.map((text) => <button type="button" key={text} className="btn btn-plain" onClick={() => send(text)}>{text}</button>)}
                <button className="btn btn-primary">{submit}</button>
            </div>
        </form>
    );
}

/* Files */

export const readFile = (file) =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('This file cannot be read.'));
        reader.readAsDataURL(file);
    });
/** Pictures are made smaller, because a browser keeps only about 5 MB. */
export async function shrink(file, side = 480) {
    if (!file.type.startsWith('image/')) throw new Error('Choose a picture.');
    const source = await readFile(file);
    const image = new Image();
    await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('This picture cannot be opened.'));
        image.src = source;
    });
    const scale = Math.min(1, side / Math.max(image.width || side, image.height || side));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((image.width || side) * scale));
    canvas.height = Math.max(1, Math.round((image.height || side) * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
}
export function ImagePick({ value, onChange, round }) {
    const pick = async (e) => {
        const [file] = e.target.files;
        e.target.value = '';
        if (!file) return;
        try {
            onChange(await shrink(file, 300));
        } catch (error) {
            toast(error.message, 'error');
        }
    };
    return (
        <div className="flex items-center gap-4">
            {value ? <img src={value} alt="" className={`h-20 w-20 border object-cover ${round ? 'rounded-full' : 'rounded-md'}`} /> : <span className={`muted flex h-20 w-20 items-center justify-center border-2 border-dashed border-gray-300 text-xs ${round ? 'rounded-full' : 'rounded-md'}`}>None</span>}
            <label className="btn btn-plain cursor-pointer">Upload<input type="file" accept="image/*" className="sr-only" onChange={pick} /></label>
            {value && <button type="button" className="btn btn-plain text-red-600" onClick={() => onChange('')}>Delete</button>}
        </div>
    );
}
export function download(name, content, type) {
    const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** The usual list with a pop-up form. */
export function Crud({ title, note, one, table, rows, cols, search, filters, start, fields, blank = {}, check, perms = {}, more, onSave, onDelete, deleteText }) {
    const { can } = useMe();
    const [open, setOpen] = useState(null);
    const close = () => setOpen(null);
    return (
        <Page title={title} note={note} actions={can(perms.add) && <button className="btn btn-primary" onClick={() => setOpen(blank)}>Add {one}</button>}>
            <Table
                rows={rows} cols={cols} search={search} filters={filters} start={start} empty={`No ${table} found.`}
                actions={(row) => (
                    <>
                        {more?.(row)}
                        {can(perms.edit) && <IconButton icon="edit" title={`Edit ${one}`} onClick={() => setOpen(row)} />}
                        {can(perms.del) && <IconButton icon="trash" title={`Delete ${one}`} danger onClick={() => askDelete(deleteText ?? `Are you sure you want to delete this ${one.toLowerCase()}?`, () => onDelete(row), `${one} deleted successfully.`)} />}
                    </>
                )}
            />
            {open && (
                <Modal title={`${open.id ? 'Edit' : 'Add'} ${one}`} onClose={close}>
                    <Form
                        fields={fields} start={open} check={(v) => check?.(v, current())} onCancel={close} submit={open.id ? 'Update' : 'Create'}
                        onSave={(v) => attempt(() => onSave(v), `${one} ${open.id ? 'updated' : 'created'} successfully.`) && close()}
                    />
                </Modal>
            )}
        </Page>
    );
}
