import { ImageResponse } from "next/og"

export const alt = "Zent finance dashboard"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          alignItems: "center",
          background:
            "radial-gradient(circle at 75% 20%, #3f3f46 0%, #18181b 38%, #09090b 75%)",
          color: "#fafafa",
          display: "flex",
          height: "100%",
          justifyContent: "center",
          width: "100%",
        }}
      >
        <div
          style={{
            alignItems: "center",
            display: "flex",
            gap: 52,
            width: 960,
          }}
        >
          <div
            style={{
              alignItems: "center",
              background: "linear-gradient(145deg, #27272a, #09090b)",
              border: "2px solid #3f3f46",
              borderRadius: 44,
              boxShadow: "0 32px 80px rgba(0, 0, 0, 0.45)",
              display: "flex",
              fontSize: 132,
              fontWeight: 700,
              height: 220,
              justifyContent: "center",
              width: 220,
            }}
          >
            Z
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ fontSize: 88, fontWeight: 700, letterSpacing: -4 }}>
              Zent
            </div>
            <div style={{ color: "#d4d4d8", fontSize: 38 }}>
              Your finances, clearly organized.
            </div>
            <div style={{ color: "#a1a1aa", fontSize: 25 }}>
              Track accounts, transactions, cards, and recurring expenses.
            </div>
          </div>
        </div>
      </div>
    ),
    size
  )
}
