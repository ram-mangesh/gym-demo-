import { addDays, addMonths, FREQUENCIES, invoiceMembership, parse, today, totals } from './rules.js';

export const PERMISSIONS = {
    Dashboard: ['view_dashboard'],
    Services: ['view_services', 'add_service', 'edit_service', 'delete_service'],
    Exercises: ['view_exercises', 'add_exercise', 'edit_exercise', 'delete_exercise'],
    'Activity Classes': ['view_activity_classes', 'add_activity_class', 'edit_activity_class', 'delete_activity_class', 'schedule_activity_class', 'view_staff_schedule'],
    Memberships: ['view_memberships', 'add_membership', 'edit_membership', 'delete_membership', 'view_user_memberships'],
    Members: ['view_members', 'add_member', 'edit_member', 'delete_member'],
    Staff: ['view_staff', 'add_staff', 'edit_staff', 'delete_staff', 'change_password'],
    Invoices: ['view_invoices', 'add_invoice', 'edit_invoice', 'delete_invoice'],
    Payments: ['view_payments', 'add_payment', 'edit_payment', 'delete_payment', 'download_payment_receipt'],
    Reports: ['view_membership_reports', 'view_revenue_reports'],
    Messages: ['view_messages', 'add_message', 'edit_message', 'delete_message'],
    'Member Attendance': ['view_member_attendance', 'add_member_attendance', 'edit_member_attendance', 'delete_member_attendance'],
    'Staff Attendance': ['view_staff_attendance', 'add_staff_attendance', 'edit_staff_attendance', 'delete_staff_attendance'],
    'QR Codes': ['view_qr_codes', 'download_qr_code', 'scan_qr_code'],
    Administration: ['manage_roles', 'manage_settings'],
};
const ALL = Object.values(PERMISSIONS).flat();
const STAFF = ALL.filter(
    (p) =>
        !['view_user_memberships', 'manage_roles', 'delete_member', 'delete_invoice', 'delete_payment', 'change_password'].includes(p) &&
        !/^(add|edit|delete)_(service|exercise|activity_class|membership)$|^schedule_|_staff$|_reports$/.test(p),
);

// The same small random sequence every time, so the demo always looks alike.
function random(start) {
    let n = start;
    return (below) => {
        n = (n * 16807) % 2147483647;
        return n % below;
    };
}

export function seed() {
    const t = today();
    const pick = random(20261);
    const list = (rows) => rows.map((row, i) => ({ id: i + 1, ...row }));

    const people = [
        ['Aarav Mehta', 'male'], ['Priya Nair', 'female'], ['Rohan Kapoor', 'male'], ['Sneha Joshi', 'female'], ['Vikram Rao', 'male'], ['Ananya Das', 'female'],
        ['Karan Malhotra', 'male'], ['Meera Iyer', 'female'], ['Aditya Singh', 'male'], ['Pooja Shah', 'female'], ['Nikhil Verma', 'male'], ['Kavya Reddy', 'female'],
        ['Rahul Bose', 'male'], ['Ishita Jain', 'female'], ['Sameer Khan', 'male'], ['Divya Menon', 'female'],
    ];
    const team = [
        ['Arjun Patel', 'male', 1, 'Personal Training & Nutrition', 'CPR, First Aid'], ['Neha Kulkarni', 'female', 3, 'Yoga', 'Yoga Level 2'],
        ['Rajesh Pillai', 'male', 2, 'Strength Training', 'Certified Personal Trainer'], ['Simran Gill', 'female', 3, 'Zumba & Aerobics', 'Zumba Instructor'],
        ['Farhan Ali', 'male', 4, 'Injury Recovery', 'Sports Therapy'], ['Lakshmi Rao', 'female', 2, 'Swimming', 'Lifeguard, First Aid'],
    ];
    const cities = [['Pune', 'Maharashtra'], ['Indore', 'Madhya Pradesh'], ['Bengaluru', 'Karnataka'], ['Jaipur', 'Rajasthan']];
    const person = ([name, gender], i, role) => {
        const [city, state] = cities[i % cities.length];
        return {
            name, gender, role,
            email: `${name.toLowerCase().replace(' ', '.')}@example.com`,
            phone: `90000000${String(i + 10).padStart(2, '0')}`,
            dob: `${1980 + ((i * 7) % 24)}-0${1 + (i % 9)}-1${i % 9}`,
            address: `${12 + i * 3}, Lake View Road`, city, state,
            emergencyName: 'Family contact', emergencyPhone: `90000001${String(i + 10).padStart(2, '0')}`,
            photo: '', active: true,
            code: `TRZ${String((i + 3) * 7919 + (role === 'member' ? 100000 : 500000))}`,
        };
    };

    const users = list([
        { ...person(['Demo Admin', 'male'], 20, 'admin'), email: 'admin@example.com', createdAt: addMonths(t, -14) },
        ...team.map((one, i) => ({
            ...person(one, i, 'staff'), createdAt: addMonths(t, -12 + i), staffTypeId: one[2], joined: addMonths(t, -12 + i),
            blood: ['A+', 'B+', 'O+', 'AB+', 'O-', 'A-'][i], specialization: one[3], certifications: one[4], medical: '',
        })),
        ...people.map((one, i) => ({ ...person(one, i, 'member'), createdAt: addDays(t, -((i * 23) % 330) - 4) })),
    ]);
    const members = users.filter((u) => u.role === 'member');
    const staff = users.filter((u) => u.role === 'staff');

    const data = {
        session: { roleId: 1, dark: false },
        gym: { name: 'Trainzy Demo Gym', email: 'gym@example.com', phone: '9000000000', website: 'https://example.com', address: '12, Lake View Road, Pune, Maharashtra 411001', logo: '', currencyId: 1, timezone: 'Asia/Kolkata' },
        roles: list([
            { name: 'Admin', key: 'admin', permissions: ALL, system: true },
            { name: 'Staff', key: 'staff', permissions: STAFF, system: true },
            { name: 'Member', key: 'member', permissions: [], system: true },
        ]),
        users,
        currencies: list([
            { name: 'Indian Rupee', code: 'INR', symbol: '₹', decimals: 2, point: '.', thousands: ',' },
            { name: 'United States Dollar', code: 'USD', symbol: '$', decimals: 2, point: '.', thousands: ',' },
            { name: 'Euro', code: 'EUR', symbol: '€', decimals: 2, point: '.', thousands: ',' },
            { name: 'British Pound', code: 'GBP', symbol: '£', decimals: 2, point: '.', thousands: ',' },
        ]),
        taxes: list([{ name: 'VAT', rate: 20 }, { name: 'Service Tax', rate: 5 }, { name: 'IGST', rate: 12 }, { name: 'SGST', rate: 6 }, { name: 'CGST', rate: 6 }]),
        products: list([
            { name: 'Protein Powder', code: 'PROT1938', description: 'Whey protein powder for muscle building', price: 2499, quantity: 100, expiry: addMonths(t, 10), taxIds: [4, 5] },
            { name: 'Pre-Workout', code: 'PRE6316', description: 'Energy boosting pre-workout supplement', price: 1299, quantity: 50, expiry: addMonths(t, 8), taxIds: [3] },
            { name: 'Resistance Bands Set', code: 'EQ5955', description: 'Set of 5 resistance bands for strength training', price: 799, quantity: 30, expiry: '', taxIds: [2] },
            { name: 'Yoga Mat', code: 'YOG3562', description: 'Non-slip yoga mat for comfortable practice', price: 599, quantity: 20, expiry: '', taxIds: [] },
        ]),
        staffTypes: list([
            { name: 'Head Trainer', slug: 'head-trainer', description: 'Oversees training programs and staff trainers.' },
            { name: 'Personal Trainer', slug: 'personal-trainer', description: 'Provides one-on-one training sessions.' },
            { name: 'Group Class Instructor', slug: 'group-class-instructor', description: 'Conducts group fitness classes.' },
            { name: 'Rehabilitation Specialist', slug: 'rehabilitation-specialist', description: 'Assists with injury recovery and therapy exercises.' },
        ]),
        metrics: list(
            [['Body Weight', 'kg'], ['Body Fat', '%'], ['Height', 'cm'], ['BMI', ''], ['Waist', 'in'], ['Neck', 'in'], ['Chest', 'in'], ['Upper Arm', 'in'], ['Quadriceps', 'in'], ['Muscle Mass', 'kg']].map(
                ([name, unit], i) => ({ name, unit, slug: name.toLowerCase().replace(' ', '-'), description: '', order: i + 1 }),
            ),
        ),
        services: list(['Gym Floor', 'Swimming Pool', 'Yoga Studio', 'Steam Room', 'Locker', 'Diet Consultation'].map((name) => ({ name, active: true }))),
        classes: list([
            { name: 'Gym Access', description: 'Access to the gym', duration: 60 },
            { name: 'Swimming', description: 'Coached pool sessions', duration: 45 },
            { name: 'Yoga', description: 'Yoga classes', duration: 60 },
            { name: 'Zumba', description: 'Zumba classes', duration: 45 },
            { name: 'Aerobics', description: 'Aerobics classes', duration: 45 },
        ]),
        plans: list([
            { name: 'Basic Membership', tagline: 'Perfect for beginners', description: 'Access to the gym floor and basic equipment.', active: true, serviceIds: [1, 5], classIds: [1], prices: [[3, 999], [4, 2799], [5, 4999], [6, 8999]] },
            { name: 'Premium Membership', tagline: 'For serious fitness enthusiasts', description: 'All facilities with priority booking for classes.', active: true, serviceIds: [1, 3, 4, 5], classIds: [1, 3, 4], prices: [[3, 1999], [4, 5499], [5, 9999], [6, 17999]] },
            { name: 'VIP Membership', tagline: 'The ultimate fitness experience', description: 'Everything, with personal trainer sessions.', active: true, serviceIds: [1, 2, 3, 4, 5, 6], classIds: [1, 2, 3, 4, 5], prices: [[3, 2999], [4, 7999], [5, 14999], [6, 26999]] },
        ]).map((plan) => ({ ...plan, prices: plan.prices.map(([frequencyId, price]) => ({ frequencyId, price })) })),
        slots: [], userMemberships: [], enrollments: [], invoices: [], payments: [], attendance: [], messages: [], exercises: [],
        measurements: [], targets: [], photos: [], documents: [],
    };

    // Each trainer teaches one class at a time.
    const timetable = [
        [1, 0, ['06:00', '07:00'], [1, 2, 3, 4, 5, 6]], [1, 2, ['18:00', '19:00'], [1, 2, 3, 4, 5, 6]],
        [2, 5, ['07:00', '07:45'], [1, 3, 5]], [3, 1, ['06:30', '07:30'], [1, 2, 3, 4, 5]],
        [4, 3, ['18:00', '18:45'], [2, 4, 6]], [5, 3, ['19:00', '19:45'], [1, 3, 5]],
    ];
    timetable.forEach(([classId, who, [start, end], days]) =>
        days.forEach((day) => data.slots.push({ id: data.slots.length + 1, classId, staffId: staff[who].id, day, date: '', start, end })),
    );

    const pay = (invoice, amount, date) => {
        const id = data.payments.length + 1;
        data.payments.push({ id, userId: invoice.userId, invoiceId: invoice.id, amount, date: `${date}T1${id % 8}:30`, mode: ['cash', 'mobile_money', 'credit_card', 'bank_transfer'][id % 4], transaction: `TRX-${2500 + id}`, status: 'completed', remarks: '' });
    };
    members.forEach((member, i) => {
        if (i === 15) return; // One member without a plan yet.
        const planId = 1 + (i % 3);
        const frequencyId = i % 5 === 4 ? 4 : 3;
        const { end } = FREQUENCIES.find((f) => f.id === frequencyId);
        // Two members have let their plan run out.
        let start = addMonths(addDays(t, i === 6 || i === 11 ? -45 : -(i * 5) % 26), frequencyId === 3 ? -3 : -6);
        let before = null;
        while (start <= t) {
            const um = { id: data.userMemberships.length + 1, userId: member.id, planId, frequencyId, start, end: end(start), auto: false, cancelled: false, renewedFrom: before };
            if ((i === 6 || i === 11) && um.end >= t) break;
            data.userMemberships.push(um);
            before = um.id;
            const invoice = invoiceMembership(data, um, start);
            const running = um.end >= t;
            const { total } = totals(invoice);
            if (!running || i % 4 < 2) pay(invoice, total, addDays(start, running ? 0 : 1) > t ? t : addDays(start, running ? 0 : 1));
            else if (i % 4 === 2) pay(invoice, Math.round(total / 2), start);
            if (running) {
                um.auto = i % 6 === 0;
                const plan = data.plans[planId - 1];
                data.slots.filter((s) => plan.classIds.includes(s.classId) && s.day === 1 + (i % 5)).slice(0, 2)
                    .forEach((s) => data.enrollments.push({ id: data.enrollments.length + 1, userId: member.id, userMembershipId: um.id, slotId: s.id }));
            }
            start = addDays(um.end, 1);
        }
    });
    // A shop sale with taxes.
    data.invoices.push({
        id: data.invoices.length + 1, number: String(data.invoices.length + 1).padStart(3, '0'), userId: members[1].id, userMembershipId: null, date: addDays(t, -2), due: addDays(t, 5),
        discountType: '%', discount: 10, notes: 'Shop purchase', cancelled: false,
        items: [
            { kind: 'product', productId: 1, name: 'Protein Powder', description: '', quantity: 1, price: 2499, taxes: [data.taxes[3], data.taxes[4]] },
            { kind: 'product', productId: 4, name: 'Yoga Mat', description: '', quantity: 2, price: 599, taxes: [] },
        ],
    });

    const visit = (user, date, hour, minute, open) =>
        data.attendance.push({
            id: data.attendance.length + 1, userId: user.id, in: `${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
            out: open ? '' : `${date}T${String(hour + 1).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, method: pick(3) ? 'scanner' : 'manual', notes: '',
        });
    for (let back = 14; back >= 1; back--) {
        const date = addDays(t, -back);
        if (parse(date).getDay() === 0) continue;
        staff.forEach((user) => pick(8) && visit(user, date, 6, pick(50)));
        members.forEach((user) => pick(5) < 2 && visit(user, date, pick(2) ? 7 : 18, pick(59)));
    }

    members.slice(0, 5).forEach((member, i) => {
        for (let k = 0; k < 6; k++) {
            const weight = 84 - i * 5 - k * 0.8;
            data.measurements.push({ id: data.measurements.length + 1, userId: member.id, date: addDays(t, -150 + k * 28), notes: '', values: { 1: Math.round(weight * 10) / 10, 2: 26 - k * 0.6, 3: 172 - i, 5: 36 - k * 0.4, 7: 39 + k * 0.2 } });
        }
        data.targets.push({ id: i + 1, userId: member.id, values: { 1: 76 - i * 5, 2: 20 } });
    });

    data.messages = list([
        { subject: 'Holiday hours', body: 'The gym opens at 8 AM on public holidays.', to: 'members', userIds: [], classId: null },
        { subject: 'New equipment', body: 'Two new squat racks have arrived. Please show members how to use them.', to: 'staff', userIds: [], classId: null },
        { subject: 'Yoga class moved', body: 'The Yoga class meets in Studio 2 from this week.', to: 'members', userIds: [], classId: 3 },
        { subject: 'Your renewal', body: 'Your membership ends soon. Please renew at the desk.', to: 'members', userIds: [members[2].id, members[4].id], classId: null },
    ]).map((m, i) => ({ ...m, fromId: 1, picked: m.userIds.length > 0, createdAt: `${addDays(t, -i * 3 - 1)}T10:00` }));

    return data;
}
