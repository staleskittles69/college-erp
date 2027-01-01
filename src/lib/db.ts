import mongoose from "mongoose";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var mongoose: MongooseCache | undefined;
}

// Kept on `global` in every environment: dev hot-reloads re-run this module, and in production
// more than one server bundle can include it. Either way they all share one connection.
const cached: MongooseCache = (global.mongoose ??= { conn: null, promise: null });

async function connectDB(): Promise<typeof mongoose> {
  if (cached.conn) {
    return cached.conn;
  }
  if (!cached.promise) {
    // Checked here, not when the file loads, so a build doesn't need the database address.
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error("MONGODB_URI is not set (see .env.example)");
    const connectionOptions = { bufferCommands: false };
    cached.promise = mongoose.connect(uri, connectionOptions);
  }
  try {
    cached.conn = await cached.promise;
  } catch (error) {
    cached.promise = null;
    throw error;
  }
  return cached.conn;
}

export default connectDB;
