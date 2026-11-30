import dns from "dns"

dns.setDefaultResultOrder("ipv4first")
dns.setServers(["8.8.8.8", "8.8.4.4"])

import express from "express"
import cookieParser from "cookie-parser"
import path from "path"
import cors from "cors"
import passport from "passport"
import session from "express-session"

import authRoutes from "./routes/auth.route.js"
import messageRoutes from "./routes/message.route.js"
import friendRoutes from "./routes/friend.route.js"
import callRoutes from "./routes/call.route.js"
import pushRoutes from "./routes/push.route.js"
import statusRoutes from "./routes/status.route.js"
import "./lib/googleAuth.js"
import { connectDB } from "./lib/db.js"
import { ENV } from "./lib/env.js"
import { app, server } from "./lib/socket.js"
import { generateToken } from "./lib/utils.js"
import CallRecord from "./models/CallRecord.js"

const __dirname = path.resolve()

const PORT = ENV.PORT || 3001

app.use("/api/status", express.json({ limit: "12mb" }))
app.use(express.json({ limit: "5mb" }))

// Log requests for debugging
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} - Origin: ${req.get("origin")}`);
  next();
});

// Sanitized CLIENT_URL is handled centrally in lib/cors.js
import { corsOriginCallback } from "./lib/cors.js"

app.use(
  cors({
    origin: corsOriginCallback,
    credentials: true,
  })
)
app.use(cookieParser())

app.use(
  session({
    secret: ENV.JWT_SECRET,
    resave: false,
    saveUninitialized: false
  })
)

app.use(passport.initialize())
app.use(passport.session())

app.get(
  "/auth/google",
  passport.authenticate("google", { scope: ["profile", "email"] })
)

app.get(
  "/auth/google/callback",
  passport.authenticate("google", { session: false }),
  (req, res) => {
    generateToken(req.user._id, res)
    res.redirect(ENV.CLIENT_URL)
  }
)

app.use("/api/auth", authRoutes)
app.use("/api/messages", messageRoutes)
app.use("/api/friends", friendRoutes)
app.use("/api/calls", callRoutes)
app.use("/api/push", pushRoutes)
app.use("/api/status", statusRoutes)

if (ENV.NODE_ENV === "production") {
  app.use(express.static(path.join(__dirname, "../frontend/dist")))

  app.get("*", (_, res) => {
    res.sendFile(path.join(__dirname, "../frontend", "dist", "index.html"))
  })
}

await connectDB()
try {
  await CallRecord.updateMany({ outcome: "ringing" }, { $set: { outcome: "interrupted" } })
} catch (error) {
  console.error("Could not recover interrupted call history:", error)
  process.exit(1)
}
server.listen(PORT, () => {
  console.log("Server running on port: " + PORT)
})