import { Avatar } from "@/components/avatar";

type Props = {
  label: string;
  people: { id: string; name: string }[];
  userId: string;
};

const most = 3; // heads shown before "+2"

// Goes around the groups. The names open from its left edge, so they always fit.
export const headsRow = "relative flex flex-wrap gap-x-5 gap-y-3";

// A label with overlapping initials. Hovering or tapping shows the names.
export function Heads({ label, people, userId }: Props) {
  if (people.length === 0) return null;
  const names = `${label}: ${people.map(({ id, name }) => (id === userId ? "You" : name)).join(", ")}`;
  const extra = people.length - most;

  return (
    <button type="button" aria-label={names} className="group/heads rounded-lg text-left">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-0 z-10 w-max max-w-full -translate-y-[calc(100%+0.25rem)] rounded-lg bg-main px-2.5 py-1.5 text-xs break-words text-on-main opacity-0 transition-opacity duration-150 group-hover/heads:opacity-100 group-focus/heads:opacity-100"
      >
        {names}
      </span>
      <span className="block text-xs text-muted">{label}</span>
      <span className="mt-1.5 flex -space-x-2">
        {people.slice(0, most).map(({ id, name }) => (
          <span key={id} className="rounded-full ring-2 ring-card">
            <Avatar id={id} name={name} isMe={id === userId} size="size-8 text-xs" />
          </span>
        ))}
        {extra > 0 && (
          <span className="grid size-8 place-items-center rounded-full bg-soft text-xs font-semibold ring-2 ring-card">
            +{extra}
          </span>
        )}
      </span>
    </button>
  );
}
