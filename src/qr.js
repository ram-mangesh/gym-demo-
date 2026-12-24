/** A small QR code maker: byte mode, error correction M, versions 1 to 3 (up to 42 characters). */

const SIZES = [
    { data: 16, ecc: 10 },
    { data: 28, ecc: 16 },
    { data: 44, ecc: 26 },
];
const EXP = [];
const LOG = [];
for (let i = 0, x = 1; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x = x << 1 ^ (x & 128 ? 0x11d : 0);
}
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function errorCodes(data, count) {
    let gen = [1];
    for (let i = 0; i < count; i++) {
        const next = Array(gen.length + 1).fill(0);
        gen.forEach((g, j) => {
            next[j] ^= g;
            next[j + 1] ^= mul(g, EXP[i]);
        });
        gen = next;
    }
    const rest = [...data, ...Array(count).fill(0)];
    for (let i = 0; i < data.length; i++) {
        const lead = rest[i];
        gen.forEach((g, j) => (rest[i + j] ^= mul(g, lead)));
    }
    return rest.slice(data.length);
}

/** Rows of true (dark) and false squares, without the white border. */
export function qrMatrix(text) {
    const bytes = [...new TextEncoder().encode(text)];
    const version = SIZES.findIndex((s) => bytes.length <= s.data - 2) + 1;
    if (!version) throw new Error('Text is too long for a QR code');
    const { data: room, ecc } = SIZES[version - 1];

    const bits = [0, 1, 0, 0];
    const push = (value, count) => {
        for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1);
    };
    push(bytes.length, 8);
    bytes.forEach((b) => push(b, 8));
    for (let i = 0; i < 4 && bits.length < room * 8; i++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    const words = [];
    for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let pad = 0xec; words.length < room; pad ^= 0xec ^ 0x11) words.push(pad);
    const stream = [...words, ...errorCodes(words, ecc)].flatMap((w) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (w >> i) & 1));

    const n = 17 + version * 4;
    const grid = Array.from({ length: n }, () => Array(n).fill(null));
    const finder = (r, c) => {
        for (let y = -1; y <= 7; y++)
            for (let x = -1; x <= 7; x++)
                if (grid[r + y]?.[c + x] !== undefined) {
                    const ring = Math.max(Math.abs(y - 3), Math.abs(x - 3));
                    grid[r + y][c + x] = ring !== 2 && ring < 4;
                }
    };
    finder(0, 0);
    finder(0, n - 7);
    finder(n - 7, 0);
    for (let i = 8; i < n - 8; i++) grid[6][i] = grid[i][6] = i % 2 === 0;
    if (version > 1)
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) grid[n - 7 + y][n - 7 + x] = Math.max(Math.abs(y), Math.abs(x)) !== 1;
    // Error correction M with mask 0, with its check bits.
    const format = [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0].map(Boolean);
    format.forEach((bit, i) => {
        if (i < 6) grid[8][i] = bit;
        else if (i < 8) grid[8][i + 1] = bit;
        else if (i === 8) grid[7][8] = bit;
        else grid[14 - i][8] = bit;
        if (i < 7) grid[n - 1 - i][8] = bit;
        else grid[8][n - 15 + i] = bit;
    });
    grid[n - 8][8] = true;

    let at = 0;
    for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
        if (right === 6) right--;
        for (let k = 0; k < n; k++) {
            const y = up ? n - 1 - k : k;
            for (const x of [right, right - 1])
                if (grid[y][x] === null) grid[y][x] = Boolean(stream[at++] ^ ((y + x) % 2 === 0 ? 1 : 0));
        }
    }
    return grid;
}

export const qrPath = (text) =>
    qrMatrix(text).map((row, y) => row.map((dark, x) => (dark ? `M${x + 2} ${y + 2}h1v1h-1z` : '')).join('')).join('');
export const qrSize = (text) => qrMatrix(text).length + 4;

export function qrPng(text, scale = 12) {
    const grid = qrMatrix(text);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = (grid.length + 8) * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    grid.forEach((row, y) => row.forEach((dark, x) => dark && ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale)));
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
