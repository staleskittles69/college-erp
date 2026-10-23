import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { editTest, getTest, removeTest } from "@/server/tests/service";
import { TestBody } from "@/server/tests/schemas";

export const dynamic = "force-dynamic";

export const GET = route({ params: idParams }, ({ params }) => getTest(params.id));

// The attachment can't be changed here; it stays as uploaded.
export const PUT = route({ roles: ["admin", "teacher"], params: idParams, body: TestBody }, ({ auth, params, body }) =>
  editTest(auth, params.id, body.fields)
);

export const DELETE = route({ roles: ["admin", "teacher"], params: idParams }, ({ auth, params }) => removeTest(auth, params.id));
