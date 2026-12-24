import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addMonths, checkIn, currentMembership, dueOn, findByCode, formatMoney, frequency, invoiceStatus, membershipReport, now, renewDue, revenueReport, slotProblem, slotsOn, statusOf, toCsv, today, totals } from '../src/rules.js';
import { PERMISSIONS, seed } from '../src/seed.js';
import { invoicePdf, qrPdf } from '../src/pdf.js';
import { qrMatrix } from '../src/qr.js';

test('invoice totals take the discount off before tax', () => {
    const tax = { id: 1, name: 'GST', rate: 18 };
    const sum = totals({ discountType: '%', discount: 10, items: [{ quantity: 2, price: 500, taxes: [tax] }, { quantity: 1, price: 100, taxes: [] }] });
    assert.deepEqual([sum.sub, sum.off, sum.tax, sum.total], [1100, 110, 162, 1152]);
    assert.equal(totals({ discountType: 'fixed', discount: 50, items: [] }).total, 0);
});

test('membership periods end the day before the next one', () => {
    assert.equal(frequency(3).end('2026-01-15'), '2026-02-14');
    assert.equal(frequency(6).end('2026-03-01'), '2027-02-28');
    assert.equal(frequency(2).end('2026-12-28'), '2027-01-03');
});

test('money uses the separators of the currency', () => {
    assert.equal(formatMoney(1234567.5, { symbol: '€', decimals: 2, point: ',', thousands: '.' }), '€1.234.567,50');
    assert.equal(formatMoney(-5, { symbol: '$', decimals: 0, point: '.', thousands: ',' }), '-$5');
});

test('the sample data fits together', () => {
    const db = seed();
    const known = (table, id) => db[table].some((row) => row.id === id);
    for (const table of ['users', 'userMemberships', 'invoices', 'payments', 'slots', 'enrollments', 'attendance']) {
        assert.equal(new Set(db[table].map((r) => r.id)).size, db[table].length, table);
    }
    assert.ok(db.invoices.every((i) => known('users', i.userId)));
    assert.ok(db.payments.every((p) => known('invoices', p.invoiceId) && p.date <= now().slice(0, 10) + 'T99'));
    assert.ok(db.enrollments.every((e) => known('slots', e.slotId) && known('userMemberships', e.userMembershipId)));
    assert.equal(new Set(db.users.map((u) => u.email)).size, db.users.length);
    assert.equal(new Set(db.users.map((u) => u.code)).size, db.users.length);
    const states = db.users.filter((u) => u.role === 'member').map((u) => currentMembership(db, u.id)).map((um) => (um ? statusOf(um) : 'none'));
    assert.ok(['active', 'expired', 'none'].every((s) => states.includes(s)));
    assert.ok(['paid', 'unpaid', 'partially_paid'].every((s) => db.invoices.some((i) => invoiceStatus(db, i) === s)));
    const all = Object.values(PERMISSIONS).flat();
    assert.ok(db.roles.every((r) => r.permissions.every((p) => all.includes(p))));
    for (const slot of db.slots) assert.equal(slotProblem(db, [slot], { classId: slot.classId, day: slot.day }), null);
});

test('auto renewal continues a membership with invoices', () => {
    const db = seed();
    const um = db.userMemberships.find((one) => one.auto);
    um.start = addMonths(today(), -4);
    um.end = addDays(addMonths(today(), -3), -1);
    db.userMemberships = [um];
    const count = db.invoices.length;
    const next = renewDue(db);
    const now = currentMembership(next, um.userId);
    assert.equal(statusOf(now), 'active');
    assert.equal(next.userMemberships.filter((one) => one.auto).length, 1);
    assert.equal(next.invoices.length - count, next.userMemberships.length - 1);
    assert.equal(renewDue(next), next);
});

test('a second scan within five minutes is not counted', () => {
    const db = seed();
    const user = db.users.find((u) => u.role === 'member' && statusOf(currentMembership(db, u.id)) === 'active');
    assert.equal(findByCode(db, ` https://gym.example/x/${user.code} `), user);
    assert.equal(findByCode(db, 'nobody'), undefined);
    assert.equal(findByCode(db, ''), undefined);
    const count = db.attendance.length;
    assert.equal(checkIn(db, user, 'scanner', `${today()}T10:00`).status, 'success');
    assert.equal(checkIn(db, user, 'scanner', `${today()}T10:04`).status, 'warning');
    assert.equal(checkIn(db, user, 'scanner', `${today()}T10:06`).status, 'success');
    assert.equal(db.attendance.length, count + 2);
});

test('hours for a date replace the weekly ones, and trainers are never double booked', () => {
    const db = seed();
    const weekly = db.slots.find((s) => s.classId === 3);
    let date = today();
    while (new Date(`${date}T00:00`).getDay() !== weekly.day) date = addDays(date, 1);
    db.slots.push({ id: 999, classId: 3, staffId: weekly.staffId, day: weekly.day, date, start: '10:00', end: '11:00' });
    assert.deepEqual(slotsOn(db, date, { classId: 3 }).map((s) => s.id), [999]);
    const slot = { staffId: weekly.staffId, start: '06:45', end: '07:15' };
    assert.match(slotProblem(db, [slot], { classId: 1, day: weekly.day }), /Instructor/);
    assert.match(slotProblem(db, [slot, { ...slot, staffId: 7 }], { classId: 3, day: weekly.day }), /overlaps/);
    assert.match(slotProblem(db, [{ ...slot, end: '06:00' }], { classId: 3, day: weekly.day }), /after/);
});

test('reports add up to the payments', () => {
    const db = seed();
    const year = today().slice(0, 4);
    const paid = db.payments.filter((p) => p.date.startsWith(year)).reduce((sum, p) => sum + p.amount, 0);
    assert.equal(revenueReport(db, year).reduce((sum, r) => sum + r.total, 0), paid);
    const rows = membershipReport(db, addMonths(today(), -6), today());
    assert.ok(rows.length && rows.some((r) => r.renewals > 0) && rows.some((r) => r.lost > 0));
    assert.ok(db.invoices.every((i) => dueOn(db, i) >= 0));
});

test('a spreadsheet cannot run a name as a formula', () => {
    assert.equal(toCsv(['a'], [['=1+1'], ['-5'], ['x, "y"']]), 'a\r\n\'=1+1\r\n-5\r\n"x, ""y"""');
});

test('PDF and QR files are well formed', () => {
    const db = seed();
    const text = Buffer.from(invoicePdf(db, db.invoices.at(-1))).toString('latin1');
    assert.ok(text.startsWith('%PDF-1.4') && text.endsWith('%%EOF') && text.includes('INR '));
    const xref = Number(text.match(/startxref\n(\d+)/)[1]);
    assert.ok(text.slice(xref).startsWith('xref'));
    text.slice(xref).match(/\d{10} 00000 n/g).forEach((line, i) => assert.ok(text.slice(Number(line.slice(0, 10))).startsWith(`${i + 1} 0 obj`)));
    assert.ok(qrPdf(db, db.users).length > 1000);
    assert.deepEqual([5, 20, 40].map((n) => qrMatrix('A'.repeat(n)).length), [21, 25, 29]);
    assert.throws(() => qrMatrix('A'.repeat(60)));
});
