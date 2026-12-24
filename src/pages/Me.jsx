import { save } from '../store.js';
import { currentMembership, frequency, PASSWORD_RULES, showDate, statusOf } from '../rules.js';
import { attempt, Badge, Card, Facts, Form, Icon, Page, QrCode, toast, useMe } from '../ui.jsx';
import { checkPerson, personFields } from './Members.jsx';

export function Profile() {
    const { db, me } = useMe();
    const um = me.role === 'member' && currentMembership(db, me.id);
    return (
        <Page title="My Profile">
            <div className="grid items-start gap-5 xl:grid-cols-3">
                <Card className="xl:col-span-2"><Form key={me.id} start={me} fields={personFields} check={checkPerson(db, me.id)} submit="Save Changes" onSave={(v) => (attempt(() => save('users', v), 'Profile updated successfully'), {})} /></Card>
                {me.role !== 'admin' && (
                    <div className="space-y-5">
                        <Card title="QR Code"><QrCode text={me.code} /><p className="muted mt-3 text-sm">Present this QR code to the scanner to record your attendance.</p></Card>
                        {um && <Card title="Membership"><Facts rows={[['Membership', db.plans.find((p) => p.id === um.planId)?.name], ['Status', <Badge status={statusOf(um)} />], ['Frequency', frequency(um.frequencyId).name], ['Expiry Date', showDate(um.end)]]} /></Card>}
                    </div>
                )}
            </div>
        </Page>
    );
}

export const checkPassword = (v) => {
    const missing = PASSWORD_RULES.find(([, test]) => !test(v.password));
    if (missing) return { password: `${missing[0]} is needed.` };
    return v.again !== v.password ? { again: 'The new password confirmation does not match' } : {};
};
export const PasswordRules = ({ password = '' }) => (
    <ul className="mt-4 space-y-1 text-sm">{PASSWORD_RULES.map(([text, test]) => <li key={text} className={`flex items-center gap-2 ${test(password) ? 'text-green-700 dark:text-green-400' : 'muted'}`}><Icon name={test(password) ? 'check' : 'close'} />{text}</li>)}</ul>
);
export const Account = () => (
    <Page title="Account Settings" note="Manage your account security and preferences">
        <Card title="Change Password" className="max-w-3xl">
            <p className="mb-4 rounded-md bg-blue-50 p-3 text-sm dark:bg-blue-900">This demo has no sign-in, so a password is only checked here and never saved. Do not type a real one.</p>
            <Form fields={[{ name: 'password', label: 'New Password', type: 'password', required: true }, { name: 'again', label: 'New Password Confirmation', type: 'password', required: true }]} check={checkPassword} submit="Update Password" onSave={() => (toast('Password checked. The demo has no sign-in, so it is not saved.'), {})}>
                {(v) => <PasswordRules password={v.password} />}
            </Form>
        </Card>
    </Page>
);
