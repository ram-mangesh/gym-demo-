import { useSyncExternalStore } from 'react';
import { seed } from './seed.js';
import { renewDue } from './rules.js';

const KEY = 'trainzy-demo-v1';
const listeners = new Set();
let state = load();

function load() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY));
        if (saved?.users) return renewDue(saved);
    } catch {
        // Unreadable or blocked storage: start with the sample data.
    }
    return seed();
}

function set(next) {
    try {
        localStorage.setItem(KEY, JSON.stringify(next));
    } catch (error) {
        if (error?.name === 'QuotaExceededError') {
            throw new Error('The browser storage is full. Delete some photos or documents first.');
        }
        // Storage is blocked, as in some private windows: keep working in memory.
    }
    state = next;
    listeners.forEach((listener) => listener());
}

// Other tabs of the same browser show the same data.
if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
        if (event.key !== KEY) return;
        state = load();
        listeners.forEach((listener) => listener());
    });
}

const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

export const useDb = () => useSyncExternalStore(subscribe, () => state);
export const db = () => state;

/** Runs `change` on a copy and saves it once, or not at all if it throws. */
export function commit(change) {
    const draft = structuredClone(state);
    const result = change(draft);
    set(draft);
    return result;
}

export const nextId = (rows) => rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;

export function add(draft, table, row) {
    const saved = { ...row, id: nextId(draft[table]) };
    draft[table].push(saved);
    return saved;
}

/** Creates the row, or updates it when it has an id. */
export const save = (table, row) =>
    commit((draft) => {
        if (!row.id) return add(draft, table, row);
        const found = draft[table].find((one) => one.id === row.id);
        return Object.assign(found, row);
    });

export const remove = (table, id) =>
    commit((draft) => {
        draft[table] = draft[table].filter((row) => row.id !== id);
    });

export const resetDemo = () => {
    const { session } = state;
    set({ ...seed(), session });
};
