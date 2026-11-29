import mongoose from "mongoose";
import { ENV } from "./env.js";
import { MongoMemoryServer } from "mongodb-memory-server";

// In-memory fallback policy:
//   - NEVER used when NODE_ENV === "production": a misconfigured production
//     database must fail loudly (exit) instead of silently serving an empty
//     ephemeral database that loses every user and message.
//   - In development/test it is allowed by default and can be disabled with
//     MONGO_MEMORY_FALLBACK=false (e.g. to prove a real Atlas connection).
const memoryFallbackEnabled = () => {
  if (ENV.NODE_ENV === "production") return false;
  if (ENV.MONGO_MEMORY_FALLBACK === "false") return false;
  return true;
};

export const connectDB = async () => {
  try {
    if (!ENV.MONGO_URI) throw new Error("MONGO_URI is not set");

    const conn = await mongoose.connect(ENV.MONGO_URI);
    console.log("MONGODB CONNECTED:", conn.connection.host);
  } catch (error) {
    console.error("Error connection to MONGODB:", error.message);
    if (error.code === "ENOTFOUND" && error.syscall === "querySrv") {
      console.error("MongoDB SRV hostname could not be resolved. Check the MONGO_URI hostname, DNS, and cluster availability.");
    } else {
      console.error("Check the MongoDB URI, credentials, DNS, and Atlas network access.");
    }

    if (!memoryFallbackEnabled()) {
      console.error(
        "FATAL: refusing to start with an in-memory database " +
          `(NODE_ENV=${ENV.NODE_ENV || "undefined"}, MONGO_MEMORY_FALLBACK=${ENV.MONGO_MEMORY_FALLBACK || "unset"}).`
      );
      console.error("Fix the MongoDB connection configuration, or set MONGO_MEMORY_FALLBACK=true for local development.");
      process.exit(1);
    }

    console.log("Starting an in-memory database fallback so the backend can run anyway...");
    try {
      const mongoServer = await MongoMemoryServer.create();
      const mongoUri = mongoServer.getUri();
      const conn = await mongoose.connect(mongoUri);
      console.log("MONGODB CONNECTED:", conn.connection.host, "(Local In-Memory Fallback - data is NOT persisted)");
    } catch (fallbackError) {
      console.error("Fallback connection also failed:", fallbackError.message);
      process.exit(1);
    }
  }
};
