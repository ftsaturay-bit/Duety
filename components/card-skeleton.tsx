import { card } from "@/components/ui";

// Shown for a moment while a signed-in page loads.
export function CardSkeleton() {
  return (
    <div className={card} aria-busy="true" aria-label="Loading">
      <div className="h-7 w-32 rounded-full bg-canvas" />
      <div className="mt-3 h-4 w-48 rounded-full bg-canvas" />
      <div className="mt-6 h-11 w-full rounded-full bg-canvas" />
    </div>
  );
}
