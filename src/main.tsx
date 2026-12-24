import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { loadProfileFile } from "./profile-store";
import "./styles.css";

void loadProfileFile();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
