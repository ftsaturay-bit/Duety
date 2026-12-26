import { personTint } from "@/lib/colors";

// A person's initial in their color. Yours is grey. Decorative: the name is beside it.
type Props = { id: string; name: string; isMe: boolean; size?: string };

export function Avatar({ id, name, isMe, size = "size-9 text-sm" }: Props) {
  return (
    <span
      aria-hidden="true"
      className={`grid ${size} shrink-0 place-items-center rounded-full font-semibold ${
        isMe ? "bg-soft text-ink" : personTint(id).tile
      }`}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
