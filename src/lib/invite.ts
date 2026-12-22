export async function sendInvite(email: string, role: "judge" | "staff"): Promise<void> {
    const response = await fetch("/api/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ email, role })
    });
    if (response.ok) return;
    const body: { message?: string } | null = await response.json().catch(() => null);
    throw new Error(body?.message ?? "The invitation could not be sent.");
}
