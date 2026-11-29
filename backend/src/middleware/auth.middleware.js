import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { ENV } from "../lib/env.js";

export const protectRoute = async (req, res, next) => {
  const token = req.cookies?.jwt;
  if (!token) return res.status(401).json({ message: "Unauthorized - No token provided" });

  let decoded;
  try {
    decoded = jwt.verify(token, ENV.JWT_SECRET);
  } catch (error) {
    // Invalid or expired token: treat as unauthenticated, not a server error.
    return res.status(401).json({ message: "Unauthorized - Invalid or expired token" });
  }

  try {
    // Exclude credentials and OTP internals from anything attached to the
    // request (they are surfaced to clients via /auth/check).
    const user = await User.findById(decoded.userId).select(
      "-password -otp -otpExpires"
    );
    if (!user) return res.status(401).json({ message: "Unauthorized - User not found" });

    req.user = user;
    next();
  } catch (error) {
    console.error("Error in protectRoute middleware:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};
