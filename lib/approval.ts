// The approval rule in plain words, for the join and project pages.
export function approvalRule(mode: string, count: number | null): string {
  if (mode === "leader") return "The leader approves finished work.";
  if (mode === "majority") return "More than half of the members who can vote must approve finished work.";
  return `${count} ${count === 1 ? "member" : "members"} must approve finished work.`;
}
