import type { TestProject } from "vitest/node";

// Integration tests need a real MongoDB. Use MONGODB_TEST_URI when it's set (CI service container,
// or a local mongod); otherwise start a throwaway in-memory server for the whole run.
export default async function setup(project: TestProject) {
  if (process.env.MONGODB_TEST_URI) {
    project.provide("mongoUri", process.env.MONGODB_TEST_URI);
    return;
  }
  const { MongoMemoryServer } = await import("mongodb-memory-server-core");
  const server = await MongoMemoryServer.create();
  project.provide("mongoUri", server.getUri());
  return async () => {
    await server.stop();
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}
