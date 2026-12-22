const HTML_ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);

const headerText = (value: string) =>
    /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value).toString("base64")}?=`;

const bodyPart = (type: string, content: string) =>
    [
        `Content-Type: ${type}; charset=UTF-8`,
        "Content-Transfer-Encoding: base64",
        "",
        Buffer.from(content).toString("base64").replace(/.{76}(?=.)/g, "$&\r\n")
    ].join("\r\n");

export const createEmailMessage = (from: string, to: string, subject: string, text: string, html: string): string => {
    if (/[\r\n,;]/.test(to) || !to.includes("@")) throw new Error("Refusing to send to an invalid email address");
    const boundary = `=_khe_${crypto.randomUUID()}`;
    return [
        `From: ${from}`,
        `To: ${to}`,
        `Subject: ${headerText(subject)}`,
        "MIME-Version: 1.0",
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        bodyPart("text/plain", text),
        `--${boundary}`,
        bodyPart("text/html", html),
        `--${boundary}--`,
        ""
    ].join("\r\n");
};
