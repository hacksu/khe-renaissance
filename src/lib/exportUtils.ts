export function toCsv(rows: Record<string, unknown>[]): string {
    if (rows.length === 0) return '';
    const headers = Object.keys(rows[0]);
    const escape = (v: unknown): string => {
        const raw = v == null ? '' : String(v);
        const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(raw) && !/^\+?[\d\s().-]+$/.test(raw) ? `'${raw}` : raw;
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [
        headers.join(','),
        ...rows.map((row) => headers.map((h) => escape(row[h])).join(',')),
    ].join('\n');
}
