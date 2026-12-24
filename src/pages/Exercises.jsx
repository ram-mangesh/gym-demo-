import { useEffect, useRef, useState } from 'react';
import { remove, save } from '../store.js';
import builtIn from '../data/app-exercises.json';
import suggested from '../data/exercise-suggestions.json';
import { askDelete, attempt, Card, Form, go, label, Link, Page, readFile, toast, useMe } from '../ui.jsx';

const MUSCLES = ['chest', 'shoulders', 'biceps', 'abdomen', 'obliques', 'quads', 'forearm', 'trapezius', 'back', 'triceps', 'glutes', 'hamstrings', 'calves'];
const EQUIPMENT = ['Barbell', 'Dumbbell', 'Cable', 'Machine', 'Bodyweight', 'Weighted', 'Band', 'Kettlebell', 'Rings', 'Other'];
const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const ARTS = [...new Set([...builtIn, ...suggested].map((e) => e.art).filter(Boolean))].sort();
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

const frames = {};
const loadFrames = (art) =>
    (frames[art] ??= fetch(`./exercise-art/${encodeURIComponent(art)}.txt`).then((r) => (r.ok ? r.text() : Promise.reject(new Error('missing')))).then((text) => text.split('\n').filter((line) => line.trim())).catch(() => {
        delete frames[art];
        return [];
    }));

/** A drawing that moves only while it is on screen: a page can hold dozens. */
function Drawing({ art, media }) {
    const box = useRef(null);
    const [paths, setPaths] = useState([]);
    const [step, setStep] = useState(0);
    useEffect(() => {
        if (media) return undefined;
        let timer;
        let seen = false;
        const watcher = new IntersectionObserver(async ([entry]) => {
            clearInterval(timer);
            seen = entry.isIntersecting;
            if (!seen) return;
            const list = await loadFrames(art);
            clearInterval(timer);
            if (!seen) return;
            setPaths(list);
            if (list.length > 1) timer = setInterval(() => setStep((n) => n + 1), 390);
        });
        watcher.observe(box.current);
        return () => {
            seen = false;
            watcher.disconnect();
            clearInterval(timer);
        };
    }, [art, media]);
    const last = paths.length - 1;
    return (
        <span className="ex-pic" ref={box}>
            {media ? <img src={media} alt="" /> : <svg viewBox="0 0 512 512" aria-hidden="true"><path d={paths[last > 0 ? last - Math.abs((step % (last * 2)) - last) : 0] ?? ''} fill="currentColor" fillRule="evenodd" /></svg>}
        </span>
    );
}
const Credit = () => <p className="muted mt-6 text-xs">Animations: <a className="underline" href="https://github.com/bryllim/workout-guide" target="_blank" rel="noopener noreferrer">Workout Guide</a> by Bryl Lim, based on Everkinetic, <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a></p>;

export function Exercises({ query }) {
    const { db, can } = useMe();
    const muscle = MUSCLES.includes(query.get('muscle')) ? query.get('muscle') : '';
    const [q, setQ] = useState('');
    const [show, setShow] = useState('');
    const [level, setLevel] = useState('');
    const [limit, setLimit] = useState(60);
    useEffect(() => setLimit(60), [muscle, q, show, level]);
    const all = [
        ...db.exercises.map((e) => ({ ...e, own: true })),
        ...suggested.filter((e) => !db.exercises.some((own) => same(own.name, e.name))).map((e) => ({ ...e, inApp: false })),
        ...builtIn.map((e) => ({ ...e, inApp: true })),
    ];
    const words = q.trim().toLowerCase();
    const pool = all.filter((e) => (!muscle || e.muscle === muscle) && (!words || e.name.toLowerCase().includes(words)) && (!level || e.difficulty === level));
    const cards = pool.filter((e) => !show || e.inApp === (show === 'in'));
    const browsing = muscle || words || show || level;
    const open = (name) => {
        setQ('');
        setShow('');
        setLevel('');
        go(name ? `/exercises?muscle=${name}` : '/exercises');
    };
    const chip = (on, text, run) => <button key={text} aria-pressed={on} onClick={run} className={`btn !px-3 ${on ? 'bg-indigo-600 text-white' : 'btn-plain'}`}>{text}</button>;
    return (
        <Page title="Exercise Library" note="Green exercises are in the mobile app of your members and staff. Red ones are not: add them with one click." actions={can('add_exercise') && <Link to={`/exercises/create${muscle && `?muscle=${muscle}`}`} className="btn btn-primary">Add Exercise</Link>}>
            <Card title={muscle ? label(muscle) : browsing ? 'All muscles' : 'Choose a muscle'} action={<input type="search" className="sm:!w-72" aria-label="Search exercises" placeholder="Search exercises..." value={q} onChange={(e) => setQ(e.target.value)} />}>
                <div className="mb-4 flex flex-wrap gap-2">
                    {browsing && <button className="btn btn-dark !px-3" onClick={() => open('')}>← All muscles</button>}
                    {chip(!show, `All ${pool.length}`, () => setShow(''))}{chip(show === 'in', `✓ In app ${pool.filter((e) => e.inApp).length}`, () => setShow('in'))}{chip(show === 'out', `✕ Not in app ${pool.filter((e) => !e.inApp).length}`, () => setShow('out'))}
                    {LEVELS.map((name, i) => chip(level === name, `${'★'.repeat(i + 1)} ${name}`, () => setLevel(level === name ? '' : name)))}
                </div>
                {!browsing ? (
                    <div className="ex-grid">
                        {MUSCLES.map((name) => {
                            const own = all.filter((e) => e.muscle === name);
                            const out = own.filter((e) => !e.inApp).length;
                            return <button key={name} className="ex-card" onClick={() => open(name)}><Drawing art={builtIn.find((e) => e.muscle === name && e.art)?.art} /><b className="title">{label(name)}</b><span className="tag-in">{own.length - out} In app</span>{out > 0 && <span className="tag-out">{out} Not in app</span>}</button>;
                        })}
                    </div>
                ) : (
                    <>
                        <div className="ex-grid">
                            {cards.slice(0, limit).map((e) => (
                                <div key={`${e.own ? e.id : ''}${e.name}`} className={`ex-card ${e.inApp ? 'in' : 'out'}`}>
                                    <Drawing art={e.art} media={e.media} /><b className="title text-sm">{e.name}</b><span className="text-xs text-yellow-600" title={e.difficulty}>{'★'.repeat(LEVELS.indexOf(e.difficulty) + 1)}</span>
                                    <span className="muted text-xs">{!muscle && `${label(e.muscle)} · `}{e.equipment}</span><span className={e.inApp ? 'tag-in' : 'tag-out'}>{e.inApp ? '✓ In app' : 'Not in app'}</span>
                                    <span className="mt-auto flex flex-wrap justify-center gap-1 text-xs">
                                        {e.own && can('edit_exercise') && <><button className="btn btn-plain !px-2 !py-1 !text-xs" onClick={() => attempt(() => save('exercises', { id: e.id, inApp: !e.inApp }), e.inApp ? `${e.name} is hidden from the app.` : `${e.name} is now in the app.`)}>{e.inApp ? 'Hide' : 'Show in app'}</button><Link className="btn btn-plain !px-2 !py-1 !text-xs" to={`/exercises/${e.id}/edit`}>Edit</Link></>}
                                        {e.own && can('delete_exercise') && <button className="btn btn-plain !px-2 !py-1 !text-xs text-red-600" onClick={() => askDelete('Are you sure you want to delete this exercise?', () => remove('exercises', e.id), 'Exercise deleted successfully.')}>Delete</button>}
                                        {!e.own && !e.inApp && can('add_exercise') && <button className="btn !bg-red-600 !px-2 !py-1 !text-xs text-white" onClick={() => attempt(() => save('exercises', { ...e, inApp: true }), `${e.name} is now in the app.`)}>+ Add to app</button>}
                                    </span>
                                </div>
                            ))}
                        </div>
                        {!cards.length && <p className="muted text-sm">No exercises found. {can('add_exercise') && words && <Link className="text-blue-600 underline" to={`/exercises/create?name=${encodeURIComponent(q.trim())}${muscle && `&muscle=${muscle}`}`}>Create "{q.trim()}"</Link>}</p>}
                        {cards.length > limit && <p className="mt-5 text-center"><button className="btn btn-plain" onClick={() => setLimit(limit + 60)}>Show more ({cards.length - limit})</button></p>}
                    </>
                )}
                <Credit />
            </Card>
        </Page>
    );
}

export function ExerciseForm({ id, query }) {
    const { db } = useMe();
    const old = db.exercises.find((e) => e.id === id);
    const [q, setQ] = useState('');
    const [limit, setLimit] = useState(18);
    if (id && !old) return <Page title="Exercise not found" back="/exercises" />;
    const arts = ARTS.filter((art) => art.replaceAll('-', ' ').includes(q.trim().toLowerCase()));
    const upload = async (e, set) => {
        const [file] = e.target.files;
        e.target.value = '';
        if (!file) return;
        if (!['image/gif', 'image/webp', 'image/png', 'image/jpeg'].includes(file.type) || file.size > 1024 * 1024) return toast('Choose a GIF or picture of up to 1 MB.', 'error');
        set({ media: await readFile(file), art: '' });
    };
    return (
        <Page title={old ? 'Edit Exercise' : 'Create Exercise'} back="/exercises">
            <Card>
                <Form
                    start={old ? { ...old, steps: (old.steps ?? []).join('\n') } : { name: query.get('name') ?? '', muscle: query.get('muscle') ?? '', secondary: [], equipment: 'Barbell', difficulty: 'Beginner', art: '', media: '', steps: '', inApp: true }} submit={old ? 'Update Exercise' : 'Create Exercise'}
                    fields={(v) => [
                        { name: 'name', label: 'Name', required: true, minLength: 3, maxLength: 100, placeholder: 'Such as Sled Push' }, { name: 'muscle', label: 'Main muscle', type: 'select', required: true, options: MUSCLES.map((m) => [m, label(m)]) },
                        { name: 'equipment', label: 'Equipment', type: 'select', required: true, options: EQUIPMENT.map((one) => [one, one]) }, { name: 'difficulty', label: 'Level', type: 'select', required: true, options: LEVELS.map((l, i) => [l, `${'★'.repeat(i + 1)} ${l}`]) },
                        { name: 'secondary', label: 'Other muscles worked', type: 'checks', options: MUSCLES.filter((m) => m !== v.muscle).map((m) => [m, label(m)]) }, { name: 'steps', label: 'Instructions', type: 'textarea', rows: 5, hint: 'Write one step per line, up to 20.', maxLength: 10000 }, { name: 'inApp', label: 'In app', type: 'check' },
                    ]}
                    check={(v) => {
                        const steps = v.steps.split('\n').filter((s) => s.trim());
                        if ([...builtIn, ...db.exercises.filter((e) => e.id !== id)].some((e) => same(e.name, v.name))) return { name: 'There is already an exercise with this name.' };
                        if (steps.length > 20 || steps.some((s) => s.length > 500)) return { steps: 'Up to 20 steps of 500 characters each.' };
                        return v.art || v.media ? {} : { form: 'Choose an animation or upload your own GIF.' };
                    }}
                    onSave={(v) => {
                        const steps = v.steps.split('\n').map((s) => s.trim()).filter(Boolean);
                        if (attempt(() => save('exercises', { ...v, steps, secondary: v.secondary.filter((m) => m !== v.muscle) }), `Exercise ${old ? 'updated' : 'created'} successfully.`)) go(`/exercises?muscle=${v.muscle}`);
                        return {};
                    }}
                >
                    {(v, set) => (
                        <div className="mt-6">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="title font-semibold">Animation *</h3><label className="btn btn-plain cursor-pointer">Upload your own GIF<input type="file" accept="image/gif,image/webp,image/png,image/jpeg" className="sr-only" onChange={(e) => upload(e, set)} /></label></div>
                            {v.media && <div className="mb-3 flex items-end gap-3"><span className="w-36"><Drawing media={v.media} /></span><button type="button" className="btn btn-plain" onClick={() => set({ media: '' })}>Remove this file</button></div>}
                            <input type="search" aria-label="Search animations" placeholder="Search animations, such as squat or cable" value={q} onChange={(e) => (setQ(e.target.value), setLimit(18))} />
                            <div className="ex-grid mt-3">{arts.slice(0, limit).map((art) => <button type="button" key={art} aria-pressed={v.art === art} className={`ex-card ${v.art === art ? '!border-indigo-600 bg-indigo-50 dark:bg-indigo-900' : ''}`} onClick={() => set({ art, media: '' })}><Drawing art={art} /><span className="text-xs">{label(art.replaceAll('-', '_'))}</span></button>)}</div>
                            {!arts.length && <p className="muted mt-2 text-sm">No animation matches. Try another word, or upload your own GIF.</p>}
                            {arts.length > limit && <button type="button" className="btn btn-plain mt-3" onClick={() => setLimit(limit + 18)}>Show more ({arts.length - limit})</button>}
                        </div>
                    )}
                </Form>
                <Credit />
            </Card>
        </Page>
    );
}
