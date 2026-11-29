import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { ENV } from "../lib/env.js";

export const socketAuthMiddleware = async (socket, next) => {
  try {
    // extract token from http-only cookies (tolerate spacing / URL-encoding)
    const rawCookie = socket.handshake.headers.cookie || "";
    const rawToken = rawCookie
      .split(/;\s*/)
      .find((row) => row.startsWith("jwt="))
      ?.slice("jwt=".length);

    let token;
    try {
      token = rawToken ? decodeURIComponent(rawToken) : undefined;
    } catch {
      token = undefined;
    }

    if (!token) {
      console.log("Socket connection rejected: No token provided");
      return next(new Error("Unauthorized - No Token Provided"));
    }

    // verify the token
    const decoded = jwt.verify(token, ENV.JWT_SECRET);
    if (!decoded) {
      console.log("Socket connection rejected: Invalid token");
      return next(new Error("Unauthorized - Invalid Token"));
    }

    // find the user from db (never expose credentials/OTP internals)
    const user = await User.findById(decoded.userId).select(
      "-password -otp -otpExpires"
    );
    if (!user) {
      console.log("Socket connection rejected: User not found");
      return next(new Error("User not found"));
    }

    // attach user info to socket
    socket.user = user;
    socket.userId = user._id.toString();

    console.log(`Socket authenticated for user: ${user.fullName} (${user._id})`);

    next();
  } catch (error) {
    console.log("Error in socket authentication:", error.message);
    next(new Error("Unauthorized - Authentication failed"));
  }
};
