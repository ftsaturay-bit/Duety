"use client";

import { useLayoutEffect, useState } from "react";
import { LinkIcon } from "@/components/icons";
import { Tile } from "@/components/tile";
import { buttonSecondary, hint, input, panel, sectionHeading } from "@/components/ui";

export function InviteLink({ url }: { url: string }) {
  const [status, setStatus] = useState("");
  // Next.js keeps this page hidden after you leave it, so forget an old message.
  useLayoutEffect(() => () => setStatus(""), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Copied.");
    } catch {
      setStatus("Couldn't copy. Select the link and copy it yourself.");
    }
  }

  return (
    <section className={panel} aria-labelledby="invite-heading">
      <div className="flex items-center gap-3">
        <Tile>
          <LinkIcon />
        </Tile>
        <h2 id="invite-heading" className={sectionHeading}>
          Invite link
        </h2>
      </div>
      <input
        aria-labelledby="invite-heading"
        className={`${input} mt-4`}
        value={url}
        readOnly
        onFocus={(e) => e.target.select()}
      />
      <button type="button" className={`${buttonSecondary} mt-2`} onClick={copy}>
        Copy
      </button>
      <p role="status" className={`${hint} mt-3`}>
        {status || "Anyone with this link can join."}
      </p>
    </section>
  );
}
