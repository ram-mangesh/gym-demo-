/** Dates, money and gym rules. Nothing here touches the page or the storage. */

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isoTime = (d) => `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const today = () => iso(new Date());
export const now = () => isoTime(new Date());
export const parse = (text) => {
    const [date, time = '00:00'] = text.split('T');
    const [y, m, d] = date.split('-').map(Number);
    const [h, min] = time.split(':').map(Number);
    return new Date(y, m - 1, d, h, min);
};
export const addDays = (date, n) => {
    const d = parse(date);
    d.setDate(d.getDate() + n);
    return iso(d);
};
export const addMonths = (date, n) => {
    const d = parse(date);
    d.setMonth(d.getMonth() + n);
    return iso(d);
};
export const daysBetween = (from, to) => Math.round((parse(to.slice(0, 10)) - parse(from.slice(0, 10))) / 864e5);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export { MONTHS };
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const showDate = (text) => {
    if (!text) return '-';
    const d = parse(text);
    return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}, ${d.getFullYear()}`;
};
export const showTime = (text) => {
    const [h, m] = (text.includes('T') ? text.split('T')[1] : text).split(':').map(Number);
    return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
};
export const showDateTime = (text) => (text ? `${showDate(text)} ${showTime(text)}` : '-');

export const round = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const currencyOf = (db) => db.currencies.find((c) => c.id === db.gym.currencyId) ?? db.currencies[0];
export const formatMoney = (amount, currency) => {
    const [whole, fraction] = Math.abs(Number(amount) || 0).toFixed(currency.decimals).split('.');
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, currency.thousands);
    return `${amount < 0 ? '-' : ''}${currency.symbol}${grouped}${fraction ? currency.point + fraction : ''}`;
};
export const money = (db, amount) => formatMoney(amount, currencyOf(db));

export const FREQUENCIES = [
    { id: 1, name: 'Daily', end: (d) => addDays(d, 1) },
    { id: 2, name: 'Weekly', end: (d) => addDays(d, 6) },
    { id: 3, name: 'Monthly', end: (d) => addDays(addMonths(d, 1), -1) },
    { id: 4, name: 'Quarterly', end: (d) => addDays(addMonths(d, 3), -1) },
    { id: 5, name: 'Half Yearly', end: (d) => addDays(addMonths(d, 6), -1) },
    { id: 6, name: 'Yearly', end: (d) => addDays(addMonths(d, 12), -1) },
];
export const frequency = (id) => FREQUENCIES.find((f) => f.id === Number(id));

/* Memberships */

export const statusOf = (um) =>
    um.cancelled ? 'cancelled' : um.start > today() ? 'upcoming' : um.end < today() ? 'expired' : 'active';
export const membershipsOf = (db, userId) =>
    db.userMemberships.filter((um) => um.userId === userId).sort((a, b) => b.start.localeCompare(a.start) || b.id - a.id);
/** The running membership, or else the last one. */
export const currentMembership = (db, userId) => {
    const all = membershipsOf(db, userId);
    return all.find((um) => statusOf(um) === 'active') ?? all.find((um) => statusOf(um) !== 'upcoming') ?? all[0];
};
export const upcomingMembership = (db, userId) => membershipsOf(db, userId).find((um) => statusOf(um) === 'upcoming');
export const planPrice = (db, planId, frequencyId) =>
    db.plans.find((p) => p.id === planId)?.prices.find((p) => p.frequencyId === frequencyId)?.price ?? 0;

const idAfter = (rows) => rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;

/** The invoice for a membership. Changes `db`. */
export function invoiceMembership(db, um, date = today()) {
    const plan = db.plans.find((p) => p.id === um.planId);
    const price = planPrice(db, um.planId, um.frequencyId);
    const id = idAfter(db.invoices);
    const invoice = {
        id,
        number: String(id).padStart(3, '0'),
        userId: um.userId,
        userMembershipId: um.id,
        date,
        due: addDays(date, 7),
        discountType: '%',
        discount: 0,
        notes: 'Membership invoice',
        cancelled: false,
        items: [{ kind: 'membership', name: `${plan.name} (${frequency(um.frequencyId).name})`, description: plan.tagline, quantity: 1, price, taxes: [] }],
    };
    db.invoices.push(invoice);
    return invoice;
}

/** Continues memberships with auto renewal that ended since the last visit. */
export function renewDue(db) {
    const due = db.userMemberships.filter((um) => um.auto && !um.cancelled && um.end < today());
    if (!due.length) return db;
    const next = structuredClone(db);
    due.forEach(({ id }) => {
        let um = next.userMemberships.find((one) => one.id === id);
        while (um.end < today()) {
            const start = addDays(um.end, 1);
            const follow = next.userMemberships.find((one) => one.userId === um.userId && one.start > um.end && !one.cancelled);
            um.auto = false;
            if (follow) break;
            const renewed = { ...um, id: idAfter(next.userMemberships), start, end: frequency(um.frequencyId).end(start), auto: true, renewedFrom: um.id };
            next.userMemberships.push(renewed);
            next.enrollments.filter((e) => e.userMembershipId === um.id).forEach((e) => {
                next.enrollments.push({ ...e, id: idAfter(next.enrollments), userMembershipId: renewed.id });
            });
            invoiceMembership(next, renewed, start);
            um = renewed;
        }
    });
    return next;
}

/* Invoices */

export function totals({ items, discountType, discount }) {
    const sub = round(items.reduce((sum, item) => sum + item.quantity * item.price, 0));
    const off = round(discountType === '%' ? (sub * discount) / 100 : Number(discount) || 0);
    const kept = sub > 0 ? Math.max(0, sub - off) / sub : 0;
    const taxes = [];
    items.forEach((item) =>
        item.taxes.forEach((tax) => {
            const amount = round((item.quantity * item.price * kept * tax.rate) / 100);
            const line = taxes.find((one) => one.id === tax.id && one.rate === tax.rate);
            if (line) line.amount = round(line.amount + amount);
            else taxes.push({ ...tax, amount });
        }),
    );
    const tax = round(taxes.reduce((sum, one) => sum + one.amount, 0));
    return { sub, off, taxes, tax, total: round(Math.max(0, sub - off) + tax) };
}
export const paidOn = (db, invoice) =>
    round(db.payments.filter((p) => p.invoiceId === invoice.id && p.status === 'completed').reduce((sum, p) => sum + p.amount, 0));
export const dueOn = (db, invoice) => (invoice.cancelled ? 0 : Math.max(0, round(totals(invoice).total - paidOn(db, invoice))));
export function invoiceStatus(db, invoice) {
    if (invoice.cancelled) return 'cancelled';
    if (dueOn(db, invoice) <= 0) return 'paid';
    return paidOn(db, invoice) > 0 ? 'partially_paid' : 'unpaid';
}

/* Class schedule */

export const overlaps = (a, b) => a.start < b.end && b.start < a.end;
/** The slots on one date. A class with hours for that date ignores its weekly ones. */
export function slotsOn(db, date, { classId, staffId } = {}) {
    const day = parse(date).getDay();
    return db.classes
        .filter((c) => !classId || c.id === classId)
        .flatMap((c) => {
            const own = db.slots.filter((s) => s.classId === c.id);
            const special = own.filter((s) => s.date === date);
            return special.length ? special : own.filter((s) => !s.date && s.day === day);
        })
        .filter((s) => !staffId || s.staffId === staffId)
        .sort((a, b) => a.start.localeCompare(b.start));
}
/** What is wrong with a new set of slots for one class and day, or null. */
export function slotProblem(db, slots, { classId, day, date }) {
    for (const [i, slot] of slots.entries()) {
        if (!slot.start || !slot.end) return 'Enter a start and an end time for every slot.';
        if (slot.end <= slot.start) return 'The end time must be after the start time.';
        if (!slot.staffId) return 'Please select an instructor.';
        if (slots.slice(0, i).some((other) => overlaps(slot, other))) return 'Time slot overlaps with existing slots.';
        const busy = db.slots.some(
            (s) => s.classId !== classId && s.staffId === slot.staffId && overlaps(s, slot) && (date ? s.date === date || (!s.date && s.day === day) : !s.date && s.day === day),
        );
        if (busy) return 'Instructor has overlapping time slots on this day.';
    }
    return null;
}

/* Attendance */

export function findByCode(db, text) {
    const code = text.trim().split('/').filter(Boolean).pop() ?? '';
    return db.users.find((u) => u.role !== 'admin' && (u.code === code || String(u.id) === code));
}
/** Records a check-in unless there was one in the last five minutes. Changes `db`. */
export function checkIn(db, user, method, at = now()) {
    const minutes = (a, b) => (parse(b) - parse(a)) / 6e4;
    const recent = db.attendance.find((a) => a.userId === user.id && minutes(a.in, at) >= 0 && minutes(a.in, at) < 5);
    if (recent) return { status: 'warning', title: 'Already Checked-in', message: `${user.name} was already marked Present at ${showTime(recent.in)}.` };
    db.attendance.push({ id: idAfter(db.attendance), userId: user.id, in: at, out: '', method, notes: method === 'scanner' ? 'QR scan' : 'Manual entry' });
    const um = user.role === 'member' ? currentMembership(db, user.id) : null;
    if (user.role === 'member' && (!um || statusOf(um) !== 'active')) {
        return { status: 'warning', title: um ? 'Check-in Recorded (No Running Membership)' : 'Check-in Recorded (No Membership)', message: `${user.name} checked in at ${showTime(at)}, but has no active membership.` };
    }
    return { status: 'success', title: 'Check-in Successful', message: `Welcome, ${user.name}! Attendance recorded at ${showTime(at)}.` };
}

/* Reports */

export function membershipReport(db, from, to) {
    return db.plans.flatMap((plan) => {
        const all = db.userMemberships.filter((um) => um.planId === plan.id && !um.cancelled);
        const active = new Set(all.filter((um) => um.start <= to && um.end >= from).map((um) => um.userId));
        const lost = new Set(
            all
                .filter((um) => um.end >= from && um.end <= to && um.end < today())
                .filter((um) => !db.userMemberships.some((other) => other.userId === um.userId && other.start > um.start && !other.cancelled))
                .map((um) => um.userId),
        );
        const renewals = all.filter((um) => um.renewedFrom && um.start >= from && um.start <= to).length;
        return active.size || lost.size || renewals ? [{ id: plan.id, name: plan.name, active: active.size, lost: lost.size, renewals }] : [];
    });
}
/** Money received per plan and month. What is not for a plan is "Others". */
export function revenueReport(db, year) {
    const rows = new Map();
    db.payments
        .filter((p) => p.status === 'completed' && p.date.startsWith(String(year)))
        .forEach((p) => {
            const invoice = db.invoices.find((i) => i.id === p.invoiceId);
            const um = db.userMemberships.find((one) => one.id === invoice?.userMembershipId);
            const name = db.plans.find((plan) => plan.id === um?.planId)?.name ?? 'Others';
            if (!rows.has(name)) rows.set(name, Array(12).fill(0));
            const month = Number(p.date.slice(5, 7)) - 1;
            rows.get(name)[month] = round(rows.get(name)[month] + p.amount);
        });
    return [...rows].map(([name, months]) => ({ name, months, total: round(months.reduce((a, b) => a + b, 0)) })).sort((a, b) => b.total - a.total);
}

export const PASSWORD_RULES = [
    ['At least 8 characters long', (p) => p.length >= 8],
    ['Contains at least one uppercase letter', (p) => /[A-Z]/.test(p)],
    ['Contains at least one number', (p) => /\d/.test(p)],
    ['Contains at least one special character', (p) => /[^A-Za-z0-9]/.test(p)],
];

export function toCsv(head, rows) {
    const cell = (value) => {
        let text = String(value ?? '');
        // A spreadsheet would run text that starts like a formula.
        if (/^[=+\-@\t\r]/.test(text) && Number.isNaN(Number(text))) text = `'${text}`;
        return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    return [head, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
}
