"use client";

import { useState } from "react";
import VoidAuthLoader from "@/components/VoidAuthLoader";

export default function AuthLoaderPreviewCard() {
  const [runKey, setRunKey] = useState(0);

  return (
    <div
      onClick={() => setRunKey((value) => value + 1)}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setRunKey((value) => value + 1);
        }
      }}
      title="Click to replay dot-to-logo morph"
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        minHeight: 160,
        padding: "48px 24px",
        borderRadius: 16,
        background: "#1E1E1E",
        border: "1px solid rgba(255,255,255,0.08)",
        cursor: "pointer",
      }}
    >
      <VoidAuthLoader key={runKey} />
    </div>
  );
}
