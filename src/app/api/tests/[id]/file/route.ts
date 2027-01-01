import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { openTestFile } from "@/server/tests/service";

export const dynamic = "force-dynamic";

// The uploaded file itself, for people who can see the test.
export const GET = route({ params: idParams }, ({ auth, params }) => openTestFile(auth, params.id));
