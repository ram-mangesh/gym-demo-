import { dueOn, money, showDate, statusOf, today } from '../rules.js';
import { Badge, Card, Empty, Icon, Link, Page, Person, useMe } from '../ui.jsx';

export default function Dashboard() {
    const { db, can } = useMe();
    const members = db.users.filter((u) => u.role === 'member');
    const month = today().slice(0, 7);
    const revenue = db.payments.filter((p) => p.status === 'completed' && p.date.startsWith(month)).reduce((sum, p) => sum + p.amount, 0);
    const unpaid = db.invoices.reduce((sum, invoice) => sum + dueOn(db, invoice), 0);
    const stats = [
        ['Total Members', members.length, 'person', 'blue', '/members', 'view_members'],
        ['Active Memberships', db.userMemberships.filter((um) => statusOf(um) === 'active').length, 'membership_management', 'green', '/user-memberships', 'view_user_memberships'],
        ['Active Classes', db.classes.length, 'activity_classes', 'purple', '/activity-classes', 'view_activity_classes'],
        ['Monthly Revenue', money(db, revenue), 'finance', 'green', '/payments', 'view_payments'],
        ['Total Staff', db.users.filter((u) => u.role === 'staff').length, 'member_management', 'yellow', '/staff', 'view_staff'],
        ['Unpaid Invoices', money(db, unpaid), 'card', 'red', '/invoices', 'view_invoices'],
    ];
    const tint = { blue: 'bg-blue-100 text-blue-700', green: 'bg-green-100 text-green-700', purple: 'bg-purple-100 text-purple-700', yellow: 'bg-yellow-100 text-yellow-700', red: 'bg-red-100 text-red-700' };
    const quick = [
        ['Add Member', '/members/create', 'add_member'], ['Add Staff', '/staff/create', 'add_staff'], ['Create Invoice', '/invoices/create', 'add_invoice'],
        ['Add Payment', '/payments/create', 'add_payment'], ['Create Membership', '/memberships/create', 'add_membership'], ['Scan Attendance', '/attendance/scan', 'scan_qr_code'],
    ].filter(([, , permission]) => can(permission));
    const all = (to) => <Link to={to} className="text-sm text-blue-600 hover:underline dark:text-blue-400">View All</Link>;
    const newest = [...members].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
    const paid = [...db.payments].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    return (
        <Page title="Dashboard">
            <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {stats.map(([name, value, icon, color, to, permission]) => {
                    const inner = <><span className={`rounded-full p-3 ${tint[color]}`}><Icon name={icon} /></span><span><span className="muted block text-sm">{name}</span><span className="title text-xl font-bold">{value}</span></span></>;
                    const look = 'card flex items-center gap-4 p-4';
                    return can(permission) ? <Link key={name} to={to} className={`${look} hover:shadow-md`}>{inner}</Link> : <div key={name} className={look}>{inner}</div>;
                })}
            </div>
            <div className="grid gap-4 xl:grid-cols-3">
                <Card title="Quick Actions"><div className="space-y-1">{quick.map(([text, to]) => <Link key={to} to={to} className="flex items-center gap-2 rounded-lg p-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-700"><Icon name="plus" className="text-blue-600" />{text}</Link>)}</div></Card>
                {can('view_members') && (
                    <Card title="Recent Members" action={all('/members')}>
                        <div className="space-y-3">{newest.map((user) => <div key={user.id} className="flex items-center justify-between gap-2 text-sm"><Person user={user} to={`/members/${user.id}`} /><Badge color="blue">{showDate(user.createdAt)}</Badge></div>)}</div>
                        {!newest.length && <Empty>No recent members found</Empty>}
                    </Card>
                )}
                {can('view_payments') && (
                    <Card title="Recent Payments" action={all('/payments')}>
                        <div className="space-y-3">{paid.map((p) => (
                            <Link key={p.id} to={`/payments/${p.id}`} className="flex items-center justify-between gap-2 rounded p-1 text-sm hover:bg-gray-100 dark:hover:bg-gray-700">
                                <span><span className="title block font-medium">{db.users.find((u) => u.id === p.userId)?.name ?? 'No member'}</span><span className="muted text-xs">{showDate(p.date)}</span></span>
                                <span className="text-right"><span className="title block font-semibold">{money(db, p.amount)}</span><Badge status={p.status} /></span>
                            </Link>
                        ))}</div>
                        {!paid.length && <Empty>No recent payments found</Empty>}
                    </Card>
                )}
            </div>
        </Page>
    );
}
