import { add, commit } from './store.js';
import { frequency, invoiceMembership } from './rules.js';

/** Gives a member a plan. With `invoice` it also makes the invoice. */
export function assignPlan(draft, { userId, planId, frequencyId, start, end, auto, slotIds = [], renewedFrom = null, invoice }) {
    const um = add(draft, 'userMemberships', { userId, planId, frequencyId, start, end: end || frequency(frequencyId).end(start), auto: Boolean(auto), cancelled: false, renewedFrom });
    slotIds.forEach((slotId) => add(draft, 'enrollments', { userId, userMembershipId: um.id, slotId }));
    return { um, invoice: invoice ? invoiceMembership(draft, um) : null };
}

/** Removes a membership that has not started, with its invoice if nobody paid on it. */
export const cancelRenewal = (id) =>
    commit((draft) => {
        draft.userMemberships = draft.userMemberships.filter((um) => um.id !== id);
        draft.enrollments = draft.enrollments.filter((e) => e.userMembershipId !== id);
        draft.invoices = draft.invoices.filter((i) => i.userMembershipId !== id || draft.payments.some((p) => p.invoiceId === i.id));
    });

/** Removes a person and what belongs only to them. Invoices and payments stay for the books. */
export const deleteUser = (id) =>
    commit((draft) => {
        draft.users = draft.users.filter((u) => u.id !== id);
        ['userMemberships', 'enrollments', 'attendance', 'measurements', 'targets', 'photos', 'documents'].forEach((table) => {
            draft[table] = draft[table].filter((row) => row.userId !== id);
        });
        const slots = draft.slots.filter((s) => s.staffId === id).map((s) => s.id);
        draft.slots = draft.slots.filter((s) => s.staffId !== id);
        draft.enrollments = draft.enrollments.filter((e) => !slots.includes(e.slotId));
        draft.messages.forEach((m) => (m.userIds = m.userIds.filter((one) => one !== id)));
        // A message for only this person must not turn into one for everybody.
        draft.messages = draft.messages.filter((m) => m.userIds.length || !m.picked);
    });

export const newCode = () => `TRZ${Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => n.toString(36).padStart(2, '0')).join('').toUpperCase()}`;
