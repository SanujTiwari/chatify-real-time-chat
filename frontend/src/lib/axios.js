import axios from "axios";
import { API_URL } from "../config/api";

export const axiosInstance = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  timeout: 60000, // 60 seconds (better for Render cold starts)
});

// Add request/response interceptors for better debugging
axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    // 401 is an expected response for logged-out users (e.g. /auth/check);
    // logging it as an error creates noisy, misleading console output.
    if (status !== 401) {
      console.error("API Error:", {
        message: error.message,
        status,
        data: error.response?.data,
        url: error.config?.url,
      });
    }
    return Promise.reject(error);
  }
);
