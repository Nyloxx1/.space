import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import AccountPortal from "./AccountPortal";
import { loadProfileFile } from "./profile-store";
import "./styles.css";

const isAccountPath = window.location.pathname.replace(/\\/+$/, "") === "/account";
if (!isAccountPath) void loadProfileFile();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isAccountPath ? <AccountPortal /> : <App />}
  </React.StrictMode>,
);
