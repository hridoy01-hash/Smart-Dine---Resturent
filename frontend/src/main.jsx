import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { ConfirmProvider } from "./components/ConfirmDialog.jsx";
import { applyBranding, loadSettings } from "./settings.js";
import "./style.css";

// tab title + favicon from the last saved content, then check the server for changes
applyBranding();
loadSettings();

ReactDOM.createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <ConfirmProvider>
      <App />
    </ConfirmProvider>
  </BrowserRouter>
);
