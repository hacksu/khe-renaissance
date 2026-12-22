
export namespace Utils {
    export const isNumber = (x: any): x is number => !Number.isNaN(Number(x));
    export const toNumber = (x: any): number => isNumber(x) ? Number(x) : 0;
    export const formToDict = (form: FormData) => Array.from(form.entries())
        .filter(val => typeof val[1] === "string")
        .reduce((obj, val) => ({ ...obj, [val[0]]: val[1] }), {} as any)
    export const concatExclude = (sep: string, ...items: string[]) => items.filter(x => !!x).join(sep);
    export const isEmail = (value: string) => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(value);
    export const pluralize = (count: number, singular: string, plural: string) => count === 1 ? singular : plural;
    export const APPLICATIONS_CLOSE_AT = new Date("2027-03-06T00:00:00.000Z");
    export const hasApplicationsClosed = (now: Date = new Date()) => now >= APPLICATIONS_CLOSE_AT;
}