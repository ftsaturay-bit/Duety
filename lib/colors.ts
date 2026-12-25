export type Tint = { text: string; dot: string; tile: string };

// Gold and red are left out on purpose: they mean "start soon" and "late".
const tints: Tint[] = [
  { text: "text-teal", dot: "bg-teal", tile: "bg-teal-pale text-teal" },
  { text: "text-plum", dot: "bg-plum", tile: "bg-plum-pale text-plum" },
  { text: "text-blue", dot: "bg-blue", tile: "bg-blue-pale text-blue" },
  { text: "text-cocoa", dot: "bg-cocoa", tile: "bg-cocoa-pale text-cocoa" },
];

// A color for each project, oldest first, so a new project doesn't change the
// others. The fifth project starts over from the first color.
export function projectTints(projects: { id: string; created_at: string }[]): Map<string, Tint> {
  return new Map(
    [...projects]
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .map((project, i) => [project.id, tints[i % tints.length]]),
  );
}

// The same person always gets the same color.
export function personTint(id: string): Tint {
  const sum = [...id].reduce((total, letter) => total + letter.charCodeAt(0), 0);
  return tints[sum % tints.length];
}
