import { currencyOf, dueOn, formatMoney, paidOn, showDate, showDateTime, totals } from './rules.js';
import { qrMatrix } from './qr.js';

/** A small PDF writer: A4 pages with Helvetica text, lines and boxes. */

// Bytes of Windows-1252, the character set of the built-in fonts.
const SPECIAL = { '€': 0x80, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97 };
const bytes = (text) => [...text].map((ch) => (ch.charCodeAt(0) < 256 ? ch : String.fromCharCode(SPECIAL[ch] ?? 63))).join('');
const escape = (text) => bytes(String(text)).replace(/[\\()]/g, '\\$&').replace(/[\r\n]+/g, ' ');

// Widths of Helvetica characters 32 to 126, in thousandths of the size.
const WIDTHS = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const width = (text, size, bold) => ([...text].reduce((sum, ch) => sum + (WIDTHS[ch.charCodeAt(0) - 32] ?? 556), 0) * size * (bold ? 1.06 : 1)) / 1000;

export function createPdf() {
    const pages = [[]];
    const doc = {
        text(x, y, text, { size = 10, bold = false, right = false, grey = false, max = 0 } = {}) {
            let value = String(text ?? '');
            if (max && width(value, size, bold) > max) {
                while (value && width(`${value}...`, size, bold) > max) value = value.slice(0, -1);
                value += '...';
            }
            const left = right ? x - width(value, size, bold) : x;
            pages.at(-1).push(`BT ${grey ? '0.4 g' : '0 g'} /F${bold ? 2 : 1} ${size} Tf ${left.toFixed(2)} ${(842 - y).toFixed(2)} Td (${escape(value)}) Tj ET`);
            return doc;
        },
        line(x1, y1, x2, y2) {
            pages.at(-1).push(`0.8 G ${x1} ${842 - y1} m ${x2} ${842 - y2} l S`);
            return doc;
        },
        box(x, y, w, h) {
            pages.at(-1).push(`0 g ${x.toFixed(2)} ${(842 - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
            return doc;
        },
        page() {
            pages.push([]);
            return doc;
        },
        output() {
            const objects = [
                '<< /Type /Catalog /Pages 2 0 R >>',
                `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`,
                '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
                '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
                ...pages.flatMap((page, i) => {
                    const body = page.join('\n');
                    return [
                        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
                        `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
                    ];
                }),
            ];
            let out = '%PDF-1.4\n';
            const offsets = objects.map((object, i) => {
                const at = out.length;
                out += `${i + 1} 0 obj\n${object}\nendobj\n`;
                return at;
            });
            const xref = out.length;
            out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
            out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
            return Uint8Array.from(out, (ch) => ch.charCodeAt(0));
        },
    };
    return doc;
}

/** The rupee sign and others are not in the built-in fonts, so those use the currency code. */
const pdfMoney = (db) => {
    const currency = currencyOf(db);
    const known = [...currency.symbol].every((ch) => ch.charCodeAt(0) < 256 || SPECIAL[ch]);
    return (amount) => formatMoney(amount, known ? currency : { ...currency, symbol: `${currency.code} ` });
};

export function invoicePdf(db, invoice) {
    const cash = pdfMoney(db);
    const user = db.users.find((u) => u.id === invoice.userId);
    const sum = totals(invoice);
    const pdf = createPdf();
    pdf.text(40, 60, db.gym.name, { size: 18, bold: true, max: 340 }).text(555, 60, 'INVOICE', { size: 18, bold: true, right: true });
    pdf.text(40, 78, db.gym.address, { grey: true, size: 9, max: 340 }).text(555, 78, `INV-${invoice.number}`, { right: true });
    pdf.text(40, 92, `${db.gym.email}  ${db.gym.phone}`, { grey: true, size: 9 }).line(40, 108, 555, 108);
    pdf.text(40, 130, 'Billed To', { grey: true, size: 9 }).text(40, 146, user?.name ?? 'Deleted member', { bold: true, size: 12, max: 300 });
    pdf.text(40, 160, user?.email ?? '', { size: 9 }).text(40, 173, [user?.address, user?.city, user?.state].filter(Boolean).join(', '), { size: 9, max: 300 });
    pdf.text(555, 146, `Issued On: ${showDate(invoice.date)}`, { right: true }).text(555, 160, `Due On: ${showDate(invoice.due)}`, { right: true });
    let y = 205;
    const head = () => {
        pdf.text(40, y, 'Item', { bold: true }).text(360, y, 'Quantity', { bold: true, right: true }).text(460, y, 'Unit Price', { bold: true, right: true }).text(555, y, 'Amount', { bold: true, right: true });
        pdf.line(40, y + 7, 555, y + 7);
        y += 24;
    };
    const space = (need) => {
        if (y + need < 800) return;
        pdf.page();
        y = 60;
    };
    head();
    invoice.items.forEach((item) => {
        if (y > 760) {
            pdf.page();
            y = 60;
            head();
        }
        pdf.text(40, y, item.name, { max: 260 }).text(360, y, item.quantity, { right: true }).text(460, y, cash(item.price), { right: true }).text(555, y, cash(round2(item.quantity * item.price)), { right: true });
        if (item.description) pdf.text(40, (y += 12), item.description, { size: 8, grey: true, max: 260 });
        y += 20;
    });
    space(110 + sum.taxes.length * 16);
    pdf.line(340, y, 555, y);
    y += 18;
    const row = (label, amount, bold) => {
        pdf.text(340, y, label, { bold }).text(555, y, cash(amount), { bold, right: true });
        y += 16;
    };
    row('Sub Total', sum.sub);
    if (sum.off) row(`Discount${invoice.discountType === '%' ? ` (${invoice.discount}%)` : ''}`, -sum.off);
    sum.taxes.forEach((tax) => row(`${tax.name} (${tax.rate}%)`, tax.amount));
    row('Total Amount', sum.total, true);
    row('Paid', paidOn(db, invoice));
    row('Due Amount', dueOn(db, invoice), true);
    if (invoice.notes) {
        space(30);
        pdf.text(40, y + 10, `Notes: ${invoice.notes}`, { size: 9, grey: true, max: 500 });
    }
    return pdf.output();
}
const round2 = (n) => Math.round(n * 100) / 100;

export function receiptPdf(db, payment, modes) {
    const cash = pdfMoney(db);
    const user = db.users.find((u) => u.id === payment.userId);
    const invoice = db.invoices.find((i) => i.id === payment.invoiceId);
    const pdf = createPdf();
    pdf.text(40, 60, db.gym.name, { size: 18, bold: true, max: 300 }).text(555, 60, 'PAYMENT RECEIPT', { size: 14, bold: true, right: true }).line(40, 78, 555, 78);
    [
        ['Payment ID', payment.id], ['Payment Date', showDateTime(payment.date)], ['Member', user?.name ?? '-'], ['Invoice', invoice ? `INV-${invoice.number}` : '-'],
        ['Payment Mode', modes[payment.mode]], ['Transaction Number', payment.transaction || '-'], ['Status', payment.status], ['Remarks', payment.remarks || '-'],
    ].forEach(([label, value], i) => pdf.text(40, 110 + i * 22, label, { grey: true }).text(200, 110 + i * 22, value, { max: 350 }));
    pdf.line(40, 295, 555, 295).text(40, 320, 'Amount Paid', { size: 14, bold: true }).text(555, 320, cash(payment.amount), { size: 14, bold: true, right: true });
    return pdf.output();
}

export function qrPdf(db, users) {
    const pdf = createPdf();
    users.forEach((user, i) => {
        const place = i % 6;
        if (i && !place) pdf.page();
        const left = 60 + (place % 2) * 260;
        const top = 60 + Math.floor(place / 2) * 255;
        const grid = qrMatrix(user.code);
        const cell = 170 / grid.length;
        grid.forEach((row, y) => row.forEach((dark, x) => dark && pdf.box(left + x * cell, top + y * cell, cell + 0.05, cell + 0.05)));
        pdf.text(left, top + 190, user.name, { bold: true, size: 12, max: 220 }).text(left, top + 204, `${db.gym.name} - ${user.role}`, { size: 9, grey: true, max: 220 });
    });
    return pdf.output();
}
