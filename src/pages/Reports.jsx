import { useState } from 'react';
import { addMonths, membershipReport, money, MONTHS, revenueReport, round, today, toCsv } from '../rules.js';
import { Card, download, Empty, Page, useMe } from '../ui.jsx';
import { BarChart } from '../charts.jsx';

const first = (date) => `${date.slice(0, 7)}-01`;
const last = (date) => {
    const [y, m] = date.split('-').map(Number);
    return `${date.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
};
const RANGES = {
    'This Month': () => [first(today()), last(today())],
    'Last Month': () => [addMonths(first(today()), -1), last(addMonths(first(today()), -1))],
    'Last 3 Months': () => [addMonths(first(today()), -2), last(today())],
    'Last 6 Months': () => [addMonths(first(today()), -5), last(today())],
    'This Year': () => [`${today().slice(0, 4)}-01-01`, `${today().slice(0, 4)}-12-31`],
    'Custom Range': null,
};
const cell = 'whitespace-nowrap px-4 py-3';
const csv = (name, head, rows) => download(name, `\ufeff${toCsv(head, rows)}`, 'text/csv;charset=utf-8');

export function MembershipReport() {
    const { db } = useMe();
    const [range, setRange] = useState('This Month');
    const [[from, to], setDates] = useState(RANGES['This Month']);
    const rows = from && to && from <= to ? membershipReport(db, from, to) : [];
    const head = ['Membership Name', 'Active Customers', 'Lost Customers', 'Renewals'];
    const body = rows.map((r) => [r.name, r.active, r.lost, r.renewals]);
    const choose = (name) => {
        setRange(name);
        if (RANGES[name]) setDates(RANGES[name]());
    };
    return (
        <Page title="Membership Report" note="Membership statistics with active customers, lost customers and renewals." actions={<button className="btn btn-primary" disabled={!rows.length} onClick={() => csv('membership-report.csv', head, body)}>Export</button>}>
            <Card>
                <div className="mb-5 grid gap-3 sm:grid-cols-3">
                    <label className="text-sm">Date Range<select value={range} onChange={(e) => choose(e.target.value)}>{Object.keys(RANGES).map((name) => <option key={name}>{name}</option>)}</select></label>
                    {[['From Date', from, (v) => setDates([v, to])], ['To Date', to, (v) => setDates([from, v])]].map(([name, value, set]) => <label key={name} className="text-sm">{name}<input type="date" value={value} onChange={(e) => (setRange('Custom Range'), set(e.target.value))} /></label>)}
                </div>
                {rows.length ? (
                    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-gray-100 dark:bg-gray-700"><tr>{head.map((h) => <th key={h} className={cell}>{h}</th>)}</tr></thead><tbody>{body.map((r) => <tr key={r[0]} className="border-t border-gray-200 dark:border-gray-700">{r.map((v, i) => <td key={i} className={`${cell} ${i ? '' : 'title font-medium'}`}>{v}</td>)}</tr>)}</tbody></table></div>
                ) : <Empty>{from > to ? 'The end date must be after the start date.' : 'No membership data found'}</Empty>}
            </Card>
        </Page>
    );
}

export function RevenueReport() {
    const { db } = useMe();
    const years = [...new Set([today().slice(0, 4), ...db.payments.map((p) => p.date.slice(0, 4))])].sort().reverse();
    const [year, setYear] = useState(years[0]);
    const rows = revenueReport(db, year);
    const months = MONTHS.map((_, i) => round(rows.reduce((sum, r) => sum + r.months[i], 0)));
    const total = round(months.reduce((a, b) => a + b, 0));
    const short = MONTHS.map((m) => m.slice(0, 3));
    return (
        <Page title="Revenue Report" note="Money received for memberships and other sources in each month." actions={<button className="btn btn-primary" disabled={!rows.length} onClick={() => csv(`revenue-report-${year}.csv`, ['Membership', ...short, 'Year Total'], [...rows.map((r) => [r.name, ...r.months, r.total]), ['Monthly Total', ...months, total]])}>Export</button>}>
            <Card title={`${year}: ${money(db, total)}`} action={<label className="flex items-center gap-2 text-sm">Year<select className="!w-auto" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>}>
                {rows.length ? (
                    <>
                        <BarChart bars={months.map((value, i) => ({ label: short[i], value }))} show={(n) => money(db, n).replace(/\.00$/, '')} />
                        <div className="mt-6 overflow-x-auto"><table className="w-full text-right text-sm">
                            <thead className="bg-gray-100 dark:bg-gray-700"><tr><th className={`${cell} text-left`}>Membership</th>{short.map((m) => <th key={m} className={cell}>{m}</th>)}<th className={cell}>Year Total</th></tr></thead>
                            <tbody>
                                {rows.map((r) => <tr key={r.name} className="border-t border-gray-200 dark:border-gray-700"><td className={`${cell} title text-left font-medium`}>{r.name}</td>{r.months.map((v, i) => <td key={i} className={cell}>{v ? money(db, v) : '-'}</td>)}<td className={`${cell} title font-bold`}>{money(db, r.total)}</td></tr>)}
                                <tr className="title border-t-2 border-gray-300 font-bold dark:border-gray-600"><td className={`${cell} text-left`}>Monthly Total</td>{months.map((v, i) => <td key={i} className={cell}>{v ? money(db, v) : '-'}</td>)}<td className={cell}>{money(db, total)}</td></tr>
                            </tbody>
                        </table></div>
                    </>
                ) : <Empty>No revenue data found</Empty>}
            </Card>
        </Page>
    );
}
