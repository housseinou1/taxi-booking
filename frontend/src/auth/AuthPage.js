import React, { useState } from "react";
import { API_URL } from "../apiConfig";
import { persistAuthTokens } from "./session";
import { tr } from "../i18nText";

function AuthPage({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [userType, setUserType] = useState("rider");

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [gender, setGender] = useState("Male");

  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [profilePicture, setProfilePicture] = useState(null);

  const register = async () => {
    try {
      if (userType === "rider" && !profilePicture) {
        alert(tr("auth.riderPhotoRequired", "Rider profile photo is required."));
        return;
      }

      const payload = new FormData();
      payload.append("first_name", firstName);
      payload.append("last_name", lastName);
      payload.append("gender", gender);
      payload.append("email", email);
      payload.append("phone_number", phoneNumber);
      payload.append("password", password);
      payload.append("user_type", userType);

      if (profilePicture) {
        payload.append("profile_picture", profilePicture);
      }

      const res = await fetch(`${API_URL}/auth/register/`, {
        method: "POST",
        body: payload,
      });

      const data = await res.json();

      if (res.ok) {
        alert(tr("ui.account_created_successfully_now_login", "Account created successfully ✅ Now login"));

        setMode("login");
        setFirstName("");
        setLastName("");
        setGender("Male");
        setEmail("");
        setPhoneNumber("");
        setPassword("");
        setProfilePicture(null);
      } else {
        alert(JSON.stringify(data));
      }
    } catch (error) {
      alert(tr("ui.register_server_error", "Register server error"));
    }
  };

  const login = async () => {
    try {
      const res = await fetch(`${API_URL}/api/token/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email,
          password: password,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        persistAuthTokens({
          access: data.access,
          refresh: data.refresh,
        });
        localStorage.setItem("userType", userType);

        onLogin(userType);

        alert(tr("ui.login_successful", "Login successful ✅"));
      } else {
        alert(JSON.stringify(data));
      }
    } catch (error) {
      alert(tr("ui.login_server_error", "Login server error"));
    }
  };

  return (
    <div style={page}>
      <div style={card}>
        <h1 style={title}>🚖 Yala</h1>

        <div style={tabs}>
          <button
            style={mode === "login" ? activeTab : tab}
            onClick={() => setMode("login")}
          >{tr("common.login", "Login")}</button>

          <button
            style={mode === "register" ? activeTab : tab}
            onClick={() => setMode("register")}
          >{tr("common.register", "Register")}</button>
        </div>

        <div style={roleBox}>
          <button
            style={userType === "rider" ? activeRole : roleBtn}
            onClick={() => setUserType("rider")}
          >{tr("common.rider", "Rider")}</button>

          <button
            style={userType === "driver" ? activeRole : roleBtn}
            onClick={() => setUserType("driver")}
          >{tr("common.driver", "Driver")}</button>
        </div>

        {mode === "register" && (
          <>
            <input
              style={input}
              placeholder={tr("ui.first_name", "First Name")}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />

            <input
              style={input}
              placeholder={tr("ui.last_name", "Last Name")}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />

            <select
              style={input}
              value={gender}
              onChange={(e) => setGender(e.target.value)}
            >
              <option value="Male">{tr("auth.male", "Male")}</option>
              <option value="Female">{tr("auth.female", "Female")}</option>
            </select>

            {userType === "rider" && (
              <label style={fileLabel}>{tr("ui.rider_profile_photo_required", "Rider profile photo required")}<input
                  type="file"
                  accept="image/*"
                  required
                  onChange={(e) => setProfilePicture(e.target.files?.[0] || null)}
                  style={fileInput}
                />
              </label>
            )}
          </>
        )}

        <input
          style={input}
          placeholder={tr("auth.email", "Email")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        {mode === "register" && (
          <input
            style={input}
            placeholder="+222 Phone Number"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
          />
        )}

        <input
          style={input}
          placeholder={tr("auth.password", "Password")}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        {mode === "login" ? (
          <button style={mainBtn} onClick={login}>{tr("common.login", "Login")}</button>
        ) : (
          <button style={mainBtn} onClick={register}>{tr("ui.create_account", "Create Account")}</button>
        )}
      </div>
    </div>
  );
}

const page = {
  minHeight: "100vh",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  background: "#f3f4f6",
};

const card = {
  width: "420px",
  background: "white",
  padding: "35px",
  borderRadius: "22px",
  boxShadow: "0 4px 20px rgba(0,0,0,0.1)",
};

const title = {
  fontSize: "48px",
  marginBottom: "25px",
  color: "#0f172a",
};

const tabs = {
  display: "flex",
  gap: "10px",
  marginBottom: "15px",
};

const tab = {
  flex: 1,
  padding: "14px",
  borderRadius: "10px",
  border: "1px solid #ddd",
  background: "white",
  cursor: "pointer",
};

const activeTab = {
  flex: 1,
  padding: "14px",
  borderRadius: "10px",
  border: "none",
  background: "#0f172a",
  color: "white",
  cursor: "pointer",
};

const roleBox = {
  display: "flex",
  gap: "10px",
  marginBottom: "20px",
};

const roleBtn = {
  flex: 1,
  padding: "14px",
  borderRadius: "10px",
  border: "1px solid #ddd",
  background: "white",
  cursor: "pointer",
};

const activeRole = {
  flex: 1,
  padding: "14px",
  borderRadius: "10px",
  border: "none",
  background: "#16a34a",
  color: "white",
  cursor: "pointer",
};

const fileLabel = {
  display: "grid",
  gap: "8px",
  width: "100%",
  padding: "12px",
  marginBottom: "14px",
  borderRadius: "10px",
  border: "1px dashed #9ca3af",
  background: "#f9fafb",
  color: "#111827",
  fontWeight: "bold",
  boxSizing: "border-box",
};

const fileInput = {
  width: "100%",
  color: "#374151",
  fontWeight: "normal",
};

const input = {
  width: "100%",
  padding: "16px",
  marginBottom: "14px",
  borderRadius: "10px",
  border: "1px solid #d1d5db",
  fontSize: "15px",
  boxSizing: "border-box",
};

const mainBtn = {
  width: "100%",
  padding: "16px",
  borderRadius: "12px",
  border: "none",
  background: "#2563eb",
  color: "white",
  fontSize: "17px",
  cursor: "pointer",
  marginTop: "10px",
};

export default AuthPage;
