import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    screens: {
      sm: "640px",
      md: "1024px",
      lg: "1440px",
    },
    extend: {
      colors: {
        brand: "#065F46",
        primary: "#059669",
        action: "#047857",
        mint: "#D1FAE5",
        bg: "#F5F5F4",
        surface: "#FFFFFF",
        text: "#292524",
        muted: "#78716C",
        border: "#E7E5E4",
        danger: "#B91C1C",
        "danger-tint": "#FEE2E2",
        "danger-pressed": "#991B1B",
        warning: "#B45309",
        "warning-tint": "#FEF3C7",
        "warning-text": "#92400E",
      },
      spacing: {
        4.5: "18px",
        15: "60px",
        sidebar: "300px",
        "sidebar-collapsed": "72px",
        header: "64px",
      },
      borderRadius: {
        control: "8px",
        card: "12px",
        overlay: "16px",
      },
      boxShadow: {
        1: "0 1px 2px rgba(41,37,36,0.06)",
        2: "0 8px 24px rgba(41,37,36,0.12)",
        3: "0 16px 48px rgba(41,37,36,0.18)",
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "sans-serif"],
      },
      fontSize: {
        caption: ["13px", { lineHeight: "18px" }],
        table: ["14px", { lineHeight: "20px" }],
        nav: ["15px", { lineHeight: "22px" }],
        body: ["16px", { lineHeight: "24px" }],
        card: ["16px", { lineHeight: "24px" }],
        section: ["18px", { lineHeight: "28px" }],
        "page-title": ["24px", { lineHeight: "32px" }],
        kpi: ["30px", { lineHeight: "36px" }],
      },
      width: {
        drawer: "480px",
        "drawer-lg": "640px",
        dialog: "560px",
        "dialog-lg": "720px",
        confirm: "480px",
        auth: "420px",
      },
      maxWidth: {
        content: "1440px",
        form: "720px",
      },
    },
  },
  plugins: [],
};

export default config;
