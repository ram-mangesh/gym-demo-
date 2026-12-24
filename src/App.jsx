import { useEffect, useRef, useState } from 'react';
import { commit, resetDemo } from './store.js';
import { ask, attempt, Avatar, go, Icon, Link, Page, Popups, toast, useAddress, useMe } from './ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import { MemberForm, Members } from './pages/Members.jsx';
import MemberView from './pages/MemberView.jsx';
import { PlanForm, Plans, Services, UserMemberships } from './pages/Plans.jsx';
import { StaffForm, StaffList, StaffView } from './pages/Staff.jsx';
import { Classes, ClassSchedule, StaffSchedule } from './pages/Classes.jsx';
import { ExerciseForm, Exercises } from './pages/Exercises.jsx';
import { InvoiceForm, Invoices, InvoiceView, PaymentForm, Payments, PaymentView } from './pages/Finance.jsx';
import { AttendanceForm, AttendanceList, QrCodes, Scanner } from './pages/Attendance.jsx';
import { MembershipReport, RevenueReport } from './pages/Reports.jsx';
import { MessageForm, Messages, MessageView } from './pages/Messages.jsx';
import { Business, Currencies, Metrics, Products, Roles, StaffTypes, Taxes } from './pages/Settings.jsx';
import { Account, Profile } from './pages/Me.jsx';

const ROUTES = [
    ['/dashboard', Dashboard, 'view_dashboard'],
    ['/services', Services, 'view_services'],
    ['/exercises', Exercises, 'view_exercises'],
    ['/exercises/create', ExerciseForm, 'add_exercise'],
    ['/exercises/:id/edit', ExerciseForm, 'edit_exercise'],
    ['/activity-classes', Classes, 'view_activity_classes'],
    ['/activity-classes/:id', ClassSchedule, 'schedule_activity_class'],
    ['/staff-schedule', StaffSchedule, 'view_staff_schedule'],
    ['/memberships', Plans, 'view_memberships'],
    ['/memberships/create', PlanForm, 'add_membership'],
    ['/memberships/:id/edit', PlanForm, 'edit_membership'],
    ['/user-memberships', UserMemberships, 'view_user_memberships'],
    ['/members', Members, 'view_members'],
    ['/members/create', MemberForm, 'add_member'],
    ['/members/:id', MemberView, 'view_members'],
    ['/members/:id/edit', MemberForm, 'edit_member'],
    ['/staff', StaffList, 'view_staff'],
    ['/staff/create', StaffForm, 'add_staff'],
    ['/staff/:id', StaffView, 'view_staff'],
    ['/staff/:id/edit', StaffForm, 'edit_staff'],
    ['/invoices', Invoices, 'view_invoices'],
    ['/invoices/create', InvoiceForm, 'add_invoice'],
    ['/invoices/:id', InvoiceView, 'view_invoices'],
    ['/invoices/:id/edit', InvoiceForm, 'edit_invoice'],
    ['/payments', Payments, 'view_payments'],
    ['/payments/create', PaymentForm, 'add_payment'],
    ['/payments/:id', PaymentView, 'view_payments'],
    ['/payments/:id/edit', PaymentForm, 'edit_payment'],
    ['/reports/membership', MembershipReport, 'view_membership_reports'],
    ['/reports/revenue', RevenueReport, 'view_revenue_reports'],
    ['/user-roles', Roles, 'manage_roles'],
    ['/messages', Messages, 'view_messages'],
    ['/messages/create', MessageForm, 'add_message'],
    ['/messages/:id', MessageView, 'view_messages'],
    ['/messages/:id/edit', MessageForm, 'edit_message'],
    ['/attendance/scan', Scanner, 'scan_qr_code'],
    ['/attendance/qr-codes', QrCodes, 'view_qr_codes'],
    ['/attendance/members', AttendanceList, 'view_member_attendance', { kind: 'member' }],
    ['/attendance/members/create', AttendanceForm, 'add_member_attendance', { kind: 'member' }],
    ['/attendance/members/:id/edit', AttendanceForm, 'edit_member_attendance', { kind: 'member' }],
    ['/attendance/staff', AttendanceList, 'view_staff_attendance', { kind: 'staff' }],
    ['/attendance/staff/create', AttendanceForm, 'add_staff_attendance', { kind: 'staff' }],
    ['/attendance/staff/:id/edit', AttendanceForm, 'edit_staff_attendance', { kind: 'staff' }],
    ['/settings/business', Business, 'manage_settings'],
    ['/settings/currencies', Currencies, 'manage_settings'],
    ['/settings/taxes', Taxes, 'manage_settings'],
    ['/settings/products', Products, 'manage_settings'],
    ['/settings/staff-types', StaffTypes, 'manage_settings'],
    ['/settings/body-metrics', Metrics, 'manage_settings'],
    ['/profile', Profile],
    ['/account', Account],
];

const MENU = [
    ['Dashboard', 'dashboard', '/dashboard'],
    ['Services', 'services', '/services'],
    ['Exercises', 'exercises', '/exercises'],
    ['Activity Classes', 'activity_classes', [['Manage Activity', '/activity-classes'], ['Staff Schedule', '/staff-schedule']]],
    ['Memberships', 'membership_management', [['Membership List', '/memberships'], ['User Memberships', '/user-memberships']]],
    ['Members', 'person', '/members'],
    ['Staff', 'member_management', '/staff'],
    ['Finance', 'finance', [['Invoices', '/invoices'], ['Payments', '/payments']]],
    ['Reports', 'reports', [['Membership Report', '/reports/membership'], ['Revenue Report', '/reports/revenue']]],
    ['Role Management', 'role_management', '/user-roles'],
    ['Messages', 'message_management', '/messages'],
    ['Attendance', 'attendance', [['Members', '/attendance/members'], ['Staff', '/attendance/staff'], ['Scan', '/attendance/scan'], ['QR Codes', '/attendance/qr-codes']]],
    ['Settings', 'settings', [['Business Settings', '/settings/business'], ['Currencies', '/settings/currencies'], ['Taxes', '/settings/taxes'], ['Products', '/settings/products'], ['Staff Types', '/settings/staff-types'], ['Body Metrics', '/settings/body-metrics']]],
];

function match(path) {
    const parts = path.split('/').slice(1);
    for (const [pattern, View, permission, props] of ROUTES) {
        const keys = pattern.split('/').slice(1);
        if (keys.length !== parts.length || !keys.every((key, i) => (key === ':id' ? /^\d+$/.test(parts[i]) : key === parts[i]))) continue;
        const id = keys.includes(':id') ? Number(parts[keys.indexOf(':id')]) : undefined;
        return { View, permission, props: { ...props, id } };
    }
    return null;
}

function Sidebar({ path, open, close }) {
    const { db, can } = useMe();
    const [unfolded, setUnfolded] = useState(null);
    const allowed = (to) => can(ROUTES.find(([pattern]) => pattern === to)[2]);
    const inside = (to) => path === to || path.startsWith(`${to}/`);
    const rowClass = (on) => `flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm tracking-wide ${on ? 'bg-gray-900 text-white dark:bg-gray-700' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'}`;
    return (
        <>
            {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={close} />}
            <aside className={`no-print fixed left-0 top-0 z-40 flex h-screen w-[260px] shrink-0 flex-col overflow-y-auto border-r border-gray-200 bg-white transition-transform dark:border-gray-700 dark:bg-boxdark lg:sticky lg:translate-x-0 ${open ? '' : '-translate-x-full'}`}>
                <Link to="/dashboard" className="flex items-center gap-3 px-6 py-6">
                    <img src={db.gym.logo || LOGO} alt="" className="h-10 w-10 rounded-md object-cover" />
                    <span className="title text-lg font-bold leading-tight">{db.gym.name}</span>
                </Link>
                <nav className="space-y-2 px-2 pb-8" aria-label="Main">
                    {MENU.map(([title, icon, target]) => {
                        if (typeof target === 'string') {
                            return allowed(target) && <Link key={title} to={target} onClick={close} className={rowClass(inside(target))}><Icon name={icon} />{title}</Link>;
                        }
                        const items = target.filter(([, to]) => allowed(to));
                        if (!items.length) return null;
                        const on = items.some(([, to]) => inside(to));
                        const shown = unfolded?.path === path ? unfolded.title === title : on;
                        return (
                            <div key={title}>
                                <button className={rowClass(on)} aria-expanded={shown} onClick={() => setUnfolded({ path, title: shown ? null : title })}>
                                    <Icon name={icon} /><span className="flex-1 text-left">{title}</span><Icon name="down" className={shown ? 'rotate-180' : ''} />
                                </button>
                                {shown && <div className="mt-1 space-y-1 pl-10">{items.map(([text, to]) => <Link key={to} to={to} onClick={close} className={`block py-1 text-sm ${inside(to) ? 'title font-bold' : 'muted hover:text-gray-900'}`}>{text}</Link>)}</div>}
                            </div>
                        );
                    })}
                </nav>
            </aside>
        </>
    );
}
const LOGO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="6" fill="#2f6bff"/><path d="M6 17v6M11 13v14M16 11v18M24 11v18M29 13v14M34 17v6M16 20h8" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/></svg>')}`;

const setSession = (patch) => attempt(() => commit((draft) => void Object.assign(draft.session, patch)));

function Header({ openMenu }) {
    const { db, role, me } = useMe();
    const [open, setOpen] = useState(false);
    const box = useRef(null);
    useEffect(() => {
        const away = (e) => !box.current?.contains(e.target) && setOpen(false);
        document.addEventListener('mousedown', away);
        return () => document.removeEventListener('mousedown', away);
    }, []);
    const reset = async () => {
        setOpen(false);
        if (await ask({ title: 'Reset the demo?', text: 'This deletes everything you changed and loads the sample data again.', yes: 'Yes, reset', danger: true })) {
            attempt(resetDemo, 'The sample data is loaded again.');
        }
    };
    const view = (id) => {
        setSession({ roleId: id });
        setOpen(false);
        go(db.roles.find((r) => r.id === id).permissions.includes('view_dashboard') ? '/dashboard' : '/profile');
    };
    const item = 'flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700';
    return (
        <header className="no-print sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-2 dark:border-gray-700 dark:bg-boxdark md:px-6">
            <button className="p-2 lg:invisible" onClick={openMenu} aria-label="Open menu"><Icon name="menu" size={20} /></button>
            <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-sm">
                    <span className="muted hidden sm:inline">View as</span>
                    <select aria-label="View as" className="!w-auto" value={role.id} onChange={(e) => view(Number(e.target.value))}>{db.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
                </label>
                <button className="rounded-full bg-gray-100 p-2 dark:bg-gray-700" onClick={() => setSession({ dark: !db.session.dark })} aria-label="Light or dark"><Icon name={db.session.dark ? 'moon' : 'sun'} /></button>
                <div className="relative" ref={box}>
                    <button className="flex items-center gap-2" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Account menu"><Avatar user={me} size={40} /><Icon name="down" /></button>
                    {open && (
                        <div className="card absolute right-0 mt-2 w-56 border border-gray-200 py-2 dark:border-gray-700">
                            <p className="border-b border-gray-200 px-4 pb-2 text-sm dark:border-gray-700"><b className="title block">{me.name}</b><span className="muted text-xs">{role.name}</span></p>
                            <Link to="/profile" className={item} onClick={() => setOpen(false)}><Icon name="eye" />My Profile</Link>
                            <Link to="/account" className={item} onClick={() => setOpen(false)}><Icon name="key" />Account Settings</Link>
                            <button className={item} onClick={reset}><Icon name="reset" />Reset demo data</button>
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
}

export default function App() {
    const { db, can } = useMe();
    const address = useAddress();
    const [path, query = ''] = address.split('?');
    const [menu, setMenu] = useState(false);
    const found = match(path === '/' ? '/dashboard' : path);
    useEffect(() => void document.documentElement.classList.toggle('dark', db.session.dark), [db.session.dark]);
    useEffect(() => void window.scrollTo(0, 0), [path]);
    useEffect(() => {
        if (found && !can(found.permission) && path === '/dashboard') go('/profile');
    }, [path, found, can]);
    let body = <Page title="Page not found"><Link to="/dashboard" className="btn btn-primary">Dashboard</Link></Page>;
    if (found) {
        body = can(found.permission) ? (
            <found.View key={path} {...found.props} query={new URLSearchParams(query)} />
        ) : (
            <Page title="No permission"><p>This role cannot open this page. Choose another role under "View as".</p></Page>
        );
    }
    return (
        <div className="flex min-h-screen bg-whiten dark:bg-gray-900">
            <Sidebar path={path} open={menu} close={() => setMenu(false)} />
            <div className="flex min-w-0 flex-1 flex-col">
                <Header openMenu={() => setMenu(true)} />
                <main className="flex-1 p-4 md:p-8">{body}</main>
            </div>
            <Popups />
        </div>
    );
}
