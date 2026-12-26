import { startNote, type Urgency } from "@/lib/estimate";

type Props = { urgency: Urgency; overdue: boolean; isMine?: boolean };

// Shown under a due time when time is tight. "Start now" speaks to the owner,
// so other people only see when it's running out.
export function TimeNote({ urgency, overdue, isMine = true }: Props) {
  if (overdue || urgency === "calm") return null;
  if (urgency === "late") {
    return (
      <span className="block font-semibold text-danger">{isMine ? startNote.late : "Time is running out"}</span>
    );
  }
  return isMine && <span className="block font-semibold text-gold-ink">{startNote.soon}</span>;
}
