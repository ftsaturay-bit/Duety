"use client";

import { useState } from "react";
import { buttonSmall, hint, input, label } from "@/components/ui";

export function InviteLink({ url }: { url: string }) {
  const [status, setStatus] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Copied.");
    } catch {
      setStatus("Couldn't copy. Select the link and copy it yourself.");
    }
  }

  return (
    <div className="mt-6">
      <label htmlFor="invite" className={label}>
        Invite link
      </label>
      <div className="flex gap-2">
        <input id="invite" className={input} value={url} readOnly onFocus={(e) => e.target.select()} />
        <button type="button" className={buttonSmall} onClick={copy}>
          Copy
        </button>
      </div>
      <p role="status" className={`${hint} mt-2`}>
        {status || "Anyone with this link can join."}
      </p>
    </div>
  );
}
