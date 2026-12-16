/** Client projects and the done-deal step (version 1.0.23). */

/** Holds what was typed in the done-deal step for 10 minutes when the database refuses it, so the boxes are not emptied. */
export const FINISH_DRAFT_COOKIE = "oh_fin_draft";

export const CLIENT_TYPES = ["mall", "hospital", "resort", "sme", "transport", "advertiser", "other"] as const;

export type FinishDraft = {
  id: string; won: boolean; reason?: string; client_id?: string; name?: string; type?: string; contact_name?: string; contact_phone?: string;
  amount?: string; start_date?: string; end_date?: string; kiosks?: string[];
};

/** The typed values kept for this project and this answer; nothing when the cookie is missing, unreadable or about another project. */
export function readFinishDraft(raw: string | undefined, projectId: string, won: boolean): FinishDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as FinishDraft;
    return d && d.id === projectId && d.won === won ? d : null;
  } catch { return null; }   // an unreadable cookie only means empty boxes
}
