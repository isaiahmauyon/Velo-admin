/** What every server action returns to the form that called it. */
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };
