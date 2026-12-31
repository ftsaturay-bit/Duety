import { NextResponse, type NextRequest } from "next/server";
import { opensInBrowser, proofName } from "@/lib/proof";
import { createClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

// Opens a proof file through a link that works for 60 seconds. The database
// returns the row and signs the link only for members of the project. Proof
// that is a link has no page here: screens link to it directly.
export async function GET(_request: NextRequest, { params }: RouteContext<"/proof/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: proof } = await supabase
    .from("proof")
    .select("storage_path")
    .eq("id", id)
    .eq("kind", "file")
    .maybeSingle();

  if (proof) {
    const path: string = proof.storage_path;
    const { data } = await supabase.storage
      .from("proof")
      .createSignedUrl(path, 60, { download: opensInBrowser(path) ? undefined : proofName(path) });
    if (data) return NextResponse.redirect(data.signedUrl, { headers });
  }
  return new NextResponse("We couldn't find this file.", { status: 404, headers });
}
