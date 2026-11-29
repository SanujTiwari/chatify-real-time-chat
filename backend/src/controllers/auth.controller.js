import { sendWelcomeEmail, sendOTPEmail } from "../emails/emailHandlers.js";
import { generateToken } from "../lib/utils.js";
import User from "../models/User.js";
import bcrypt from "bcryptjs";
import { ENV } from "../lib/env.js";
import cloudinary from "../lib/cloudinary.js";
import { OAuth2Client } from "google-auth-library";
import { generateOTP } from "../lib/otp.js";

const client = new OAuth2Client(ENV.GOOGLE_CLIENT_ID);

export const signup = async (req, res) => {
  const { fullName, email, password } = req.body;

  try {
    if (!fullName || !email || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    // check if emailis valid: regex
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: "Invalid email format" });
    }

    const user = await User.findOne({ email });
    if (user) {
      if (!user.isVerified) {
        return res.status(409).json({
          message: "Email not verified. Request a new code to continue.",
          code: "EMAIL_NOT_VERIFIED",
          email: user.email,
        });
      }
      return res.status(400).json({ message: "Email already exists" });
    }

    // 123456 => $dnjasdkasj_?dmsakmk
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const otp = generateOTP();
    const otpExpires = new Date(Date.now() + 5 * 60 * 1000); // 5 mins

    const newUser = new User({
      fullName,
      email,
      password: hashedPassword,
      otp,
      otpExpires,
    });

    if (newUser) {
      await newUser.save();

      try {
        await sendOTPEmail(newUser.email, otp);
      } catch (error) {
        console.error("Failed to send OTP email:", error);
        return res.status(503).json({
          message: "Account created, but the verification email could not be sent. Please retry.",
          code: "OTP_DELIVERY_FAILED",
          email: newUser.email,
        });
      }

      res.status(201).json({
        message: "OTP sent to email",
        email: newUser.email,
      });
    } else {
      res.status(400).json({ message: "Invalid user data" });
    }
  } catch (error) {
    console.error("Error in signup controller:", error);
    res.status(500).json({ message: "Internal server error", error: error.message });
  }
};

export const login = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: "Invalid credentials" });

    if (!user.isVerified) {
      if (user.otp) {
        return res.status(403).json({ message: "Email not verified. Please verify your email first." });
      } else {
        // Auto-verify old users who don't have an OTP in the database
        user.isVerified = true;
        await user.save();
      }
    }

    const isPasswordCorrect = await bcrypt.compare(password, user.password);
    if (!isPasswordCorrect) return res.status(400).json({ message: "Invalid credentials" });

    generateToken(user._id, res);

    res.status(200).json({
      _id: user._id,
      fullName: user.fullName,
      email: user.email,
      username: user.username,
      profilePic: user.profilePic,
    });
  } catch (error) {
    console.error("Error in login controller:", error);
    res.status(500).json({ message: "Internal server error", error: error.message });
  }
};

export const logout = (_, res) => {
  res.cookie("jwt", "", { maxAge: 0 });
  res.status(200).json({ message: "Logged out successfully" });
};

export const updateProfile = async (req, res) => {
  try {
    const { profilePic, fullName, bio, username } = req.body;

    if (!profilePic && !fullName && bio === undefined && username === undefined) {
      return res.status(400).json({ message: "Nothing to update" });
    }

    const userId = req.user._id;
    const updateData = {};

    if (profilePic) {
      const uploadResponse = await cloudinary.uploader.upload(profilePic);
      updateData.profilePic = uploadResponse.secure_url;
    }

    if (fullName && fullName.trim()) {
      updateData.fullName = fullName.trim();
    }

    if (bio !== undefined) {
      updateData.bio = bio.trim().slice(0, 150);
    }

    if (username !== undefined) {
      if (typeof username !== "string" || !/^[a-z0-9_]{3,30}$/.test(username.trim().toLowerCase())) {
        return res.status(400).json({ message: "Username must be 3-30 letters, numbers or underscores." });
      }
      updateData.username = username.trim().toLowerCase();
    }

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      updateData,
      { new: true }
    );

    // Never return the raw document: it would include password hash, OTP
    // fields and other internals. Return only the client-facing profile.
    res.status(200).json({
      _id: updatedUser._id,
      fullName: updatedUser.fullName,
      email: updatedUser.email,
      username: updatedUser.username,
      profilePic: updatedUser.profilePic,
      bio: updatedUser.bio,
      createdAt: updatedUser.createdAt,
    });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.username) {
      return res.status(409).json({ message: "Username is already taken." });
    }
    console.log("Error in update profile:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

export const googleLogin = async (req, res) => {
  const { credential } = req.body;

  // The GIS credential must be the raw ID-token string. Guard against a
  // missing/incorrectly-shaped value (e.g. the whole credentialResponse object)
  // so it fails fast as a client error instead of a confusing 500.
  if (!credential || typeof credential !== "string") {
    return res.status(400).json({ message: "Google credential is required" });
  }

  let payload;
  try {
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: ENV.GOOGLE_CLIENT_ID,
    });
    payload = ticket.getPayload();
  } catch (error) {
    // Invalid / expired token, wrong audience, or malformed JWT. Log the real
    // reason server-side but return 401 (unauthenticated), not 500.
    console.error("Google token verification failed:", error.message);
    return res.status(401).json({ message: "Invalid Google credential" });
  }

  try {
    const { sub, email, name, picture } = payload;

    if (!email) {
      return res.status(400).json({ message: "Google account has no email" });
    }

    let user = await User.findOne({ email });

    if (user) {
      if (!user.googleId) {
        user.googleId = sub;
        if (!user.profilePic) user.profilePic = picture;
        user.isVerified = true;
        await user.save();
      }
    } else {
      user = new User({
        fullName: name,
        email,
        googleId: sub,
        profilePic: picture,
        isVerified: true, // Auto-verify Google users
      });
      await user.save();
    }

    generateToken(user._id, res);

    res.status(200).json({
      _id: user._id,
      fullName: user.fullName,
      email: user.email,
      username: user.username,
      profilePic: user.profilePic,
    });
  } catch (error) {
    console.error("Error in googleLogin controller:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

export const verifyOTP = async (req, res) => {
  const { email, otp } = req.body;

  if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
    return res.status(400).json({ message: "Invalid OTP" });
  }

  try {
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(400).json({ message: "User not found" });
    }

    if (user.otp !== otp) {
      return res.status(400).json({ message: "Invalid OTP" });
    }

    if (!user.otpExpires || user.otpExpires <= Date.now()) {
      return res.status(400).json({ message: "OTP expired" });
    }

    const wasVerified = user.isVerified;
    user.isVerified = true;
    user.otp = undefined;
    user.otpExpires = undefined;
    await user.save();

    generateToken(user._id, res);

    res.status(200).json({
      _id: user._id,
      fullName: user.fullName,
      email: user.email,
      username: user.username,
      profilePic: user.profilePic,
      message: "Email verified successfully",
    });

    if (!wasVerified) {
      try {
        await sendWelcomeEmail(user.email, user.fullName, ENV.CLIENT_URL);
      } catch (error) {
        console.error("Failed to send welcome email:", error);
      }
    }
  } catch (error) {
    console.error("Error in verifyOTP controller:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

export const resendOTP = async (req, res) => {
  const { email } = req.body;

  try {
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(400).json({ message: "User not found" });
    }

    if (user.isVerified) {
      return res.status(400).json({ message: "User is already verified" });
    }

    const otp = generateOTP();
    const otpExpires = new Date(Date.now() + 5 * 60 * 1000);

    user.otp = otp;
    user.otpExpires = otpExpires;
    await user.save();

    try {
      await sendOTPEmail(user.email, otp);
    } catch (error) {
      console.error("Failed to send verification OTP:", error);
      return res.status(503).json({ message: "Could not send the verification email. Please try again later." });
    }

    res.status(200).json({ message: "OTP resent successfully" });
  } catch (error) {
    console.error("Error in resendOTP controller:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

export const requestLoginOTP = async (req, res) => {
  const { email } = req.body;

  try {
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(400).json({ message: "No account found with this email" });
    }

    const otp = generateOTP();
    const otpExpires = new Date(Date.now() + 5 * 60 * 1000);

    user.otp = otp;
    user.otpExpires = otpExpires;
    await user.save();

    try {
      await sendOTPEmail(user.email, otp);
    } catch (error) {
      console.error("Failed to send login OTP:", error);
      return res.status(503).json({ message: "Could not send the login email. Please try again later." });
    }

    res.status(200).json({ message: "Login OTP sent successfully" });
  } catch (error) {
    console.error("Error in requestLoginOTP controller:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};
