import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createParent, createStudent, createTeacher } from "@/test/api";
import { GET as openResource } from "@/app/api/resources/[id]/file/route";
import { GET as listResources, POST as addResource } from "@/app/api/resources/route";
import { POST as startUpload, PUT as putOffline } from "@/app/api/upload/route";
import { GET as openTest } from "@/app/api/tests/[id]/file/route";
import { GET as listTests, POST as addTest } from "@/app/api/tests/route";

// Uploaded files are private: the only way to one is through the ERP, which checks who is asking.

const store = vi.hoisted(() => ({ get: vi.fn(), del: vi.fn(), issueSignedToken: vi.fn(), presignUrl: vi.fn() }));
vi.mock("@vercel/blob", () => store);

setupTestDatabase();
beforeEach(() => {
  store.get.mockReset();
  store.get.mockImplementation(async () => ({ stream: new Response("the file").body, blob: { contentType: "text/html" } }));
});

const fileOf = (userId: unknown, name = "1-notes.pdf") => `https://store.private.blob.vercel-storage.com/uploads/${userId}/${name}`;
type Opener = typeof openResource;
const open = async (handler: Opener, id: string, user?: Parameters<typeof cookieFor>[0]) =>
  call(handler, { params: { id }, cookie: user && (await cookieFor(user)) });

async function people() {
  const teaching = [{ branch: "CSE", year: 2, sections: ["Section 1"] }];
  const [admin, { user: teacher }, { user: otherTeacher }] = [await createAdmin(), await createTeacher({ teaching }), await createTeacher()];
  const { user: student } = await createStudent({ branch: "CSE", year: 2 });
  const { user: outsider } = await createStudent({ branch: "CSE", year: 3 });
  const parent = await createParent([student._id]);
  return { admin, teacher, otherTeacher, student, outsider, parent };
}

async function share(teacher: Parameters<typeof cookieFor>[0], name?: string) {
  const { status, json } = await call(addResource, {
    method: "POST",
    cookie: await cookieFor(teacher),
    body: { title: "Notes", subject: "Maths", branch: "CSE", year: 2, fileUrl: fileOf(teacher._id, name), fileName: "Unit 1 नोट्स.pdf" },
  });
  expect(status).toBe(200);
  return json as { _id: string; fileUrl: string };
}

describe("uploading", () => {
  const start = async (user: Parameters<typeof cookieFor>[0], body: unknown) =>
    call(startUpload, { method: "POST", url: "/api/upload", cookie: await cookieFor(user), body });

  it("gives a teacher a link for one file in their own folder, capped at 10MB", async () => {
    store.issueSignedToken.mockResolvedValue({});
    store.presignUrl.mockResolvedValue({ presignedUrl: "https://store.example/put" });
    const { teacher, student } = await people();
    const size = 10 * 1024 * 1024;

    const { status, json } = await start(teacher, { name: "../Unit 1.pdf", size });
    expect([status, json]).toEqual([200, { uploadUrl: "https://store.example/put" }]);
    const limits = { pathname: expect.stringMatching(new RegExp(`^uploads/${teacher._id}/\\d+-\\.\\._Unit_1\\.pdf$`)), maximumSizeInBytes: size };
    expect(store.issueSignedToken).toHaveBeenCalledWith(expect.objectContaining({ ...limits, operations: ["put"] }));
    expect(store.presignUrl).toHaveBeenCalledWith({}, expect.objectContaining({ ...limits, operation: "put", access: "private", allowOverwrite: false }));

    store.issueSignedToken.mockClear();
    expect((await start(teacher, { name: "big.pdf", size: size + 1 })).json.error).toBe("File exceeds the 10MB limit");
    expect((await start(teacher, { name: "page.html", size: 5 })).json.error).toBe("File type not allowed");
    expect((await start(teacher, { name: "empty.pdf", size: 0 })).json.error).toBe("This file is empty");
    expect((await start(student, { name: "a.pdf", size: 5 })).status).toBe(403);
    expect(store.issueSignedToken).not.toHaveBeenCalled();
  });

  it("only takes files itself in the offline demo", async () => {
    const { teacher } = await people();
    const sent = await call(putOffline, { method: "PUT", url: "/api/upload?filename=1-a.pdf", cookie: await cookieFor(teacher), rawBody: "x" });
    expect(sent.status).toBe(404);
  });
});

describe("resource files", () => {
  it("open for the class, the uploader and admins, and nobody else", async () => {
    const { admin, teacher, otherTeacher, student, outsider, parent } = await people();
    const { _id } = await share(teacher);

    for (const user of [admin, teacher, student]) {
      const { status, json } = await open(openResource, _id, user);
      expect([status, json]).toEqual([200, "the file"]);
    }
    store.get.mockClear();
    for (const user of [otherTeacher, outsider, parent]) expect((await open(openResource, _id, user)).status).toBe(403);
    expect((await open(openResource, _id)).status).toBe(401);
    expect(store.get).not.toHaveBeenCalled();
  });

  it("never show where the file is stored", async () => {
    const { teacher, student } = await people();
    const { _id, fileUrl } = await share(teacher);
    expect(fileUrl).toBe(`/api/resources/${_id}/file`);
    const { json } = await call(listResources, { cookie: await cookieFor(student) });
    expect(JSON.stringify(json)).not.toContain("blob.vercel-storage.com");
  });

  it("are typed by their ending, not by what was claimed at upload", async () => {
    const { teacher } = await people();
    const pdf = (await open(openResource, (await share(teacher))._id, teacher)).response.headers;
    expect(pdf.get("content-type")).toBe("application/pdf");
    expect(pdf.get("content-disposition")).toMatch(/^inline; filename\*=UTF-8''Unit%201%20/);
    expect(pdf.get("cache-control")).toBe("private, no-store");
    const word = (await open(openResource, (await share(teacher, "1-notes.docx"))._id, teacher)).response.headers;
    expect(word.get("content-type")).toBe("application/octet-stream");
    expect(word.get("content-disposition")).toMatch(/^attachment;/);
  });

  it("say so when the file is gone from storage", async () => {
    const { teacher } = await people();
    const { _id } = await share(teacher);
    store.get.mockResolvedValue(null);
    expect((await open(openResource, _id, teacher)).status).toBe(404);
  });
});

describe("assignment files", () => {
  const body = { subject: "Maths", title: "Homework", date: "2027-01-10", branch: "CSE", semester: 2, section: "Section 1", attachmentName: "hw.pdf" };

  it("open for the class and staff, not for other classes or parents", async () => {
    const { admin, teacher, student, outsider, parent } = await people();
    const made = await call(addTest, { method: "POST", cookie: await cookieFor(teacher), body: { ...body, attachmentUrl: fileOf(teacher._id) } });
    expect(made.status).toBe(200);
    const [listed] = (await call(listTests, { cookie: await cookieFor(student) })).json;
    expect(listed.attachmentUrl).toBe(`/api/tests/${listed._id}/file`);

    for (const user of [admin, teacher, student]) expect((await open(openTest, listed._id, user)).status).toBe(200);
    for (const user of [outsider, parent]) expect((await open(openTest, listed._id, user)).status).toBe(403);
  });

  it("can't be used to open someone else's upload", async () => {
    const { teacher, otherTeacher } = await people();
    const attempt = await call(addTest, { method: "POST", cookie: await cookieFor(teacher), body: { ...body, attachmentUrl: fileOf(otherTeacher._id) } });
    expect(attempt.status).toBe(400);
  });
});
