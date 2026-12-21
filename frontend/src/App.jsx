import { useState, useMemo } from "react";
import { Play, Square, Hammer, Activity } from "lucide-react";

export default function App() {
  const [kp, setKp] = useState(2.0);
  const [running, setRunning] = useState(true);
  const [status, setStatus] = useState("Ready");

  const series = useMemo(() => {
    const pts = [];
    let y = 0;
    const dt = 0.05;
    for (let i = 0; i <= 100; i++) {
      const t = i * dt;
      const ref = t >= 1 ? 1 : 0;
      const err = ref - y;
      y = y + dt * (kp * err * 0.6 - 0.3 * y);
      pts.push({ t: t.toFixed(1), ref, y });
    }
    return pts;
  }, [kp]);

  const svgPoints = series
    .map((p, idx) => {
      const x = 40 + (idx / 100) * 620;
      const y = 210 - Math.min(Math.max(p.y, -0.5), 1.8) * 90;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <div style={{ fontFamily: "sans-serif", padding: 20, background: "#0f172a", color: "#e2e8f0", minHeight: "100vh" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Activity size={20} color="#eab308" />
          <strong>RE2SD-DynSim</strong>
          <span style={{ fontSize: 12, color: "#94a3b8" }}>Prototype Workbench</span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => setStatus("Built (DAG OK)")} style={{ padding: "6px 12px", background: "#0284c7", color: "#fff", border: 0, borderRadius: 6, cursor: "pointer", display: "flex", gap: 6, alignItems: "center" }}>
            <Hammer size={14} /> BUILD
          </button>
          <button onClick={() => { setRunning(true); setStatus("Running"); }} style={{ padding: "6px 12px", background: "#4d7c0f", color: "#fff", border: 0, borderRadius: 6, cursor: "pointer", display: "flex", gap: 6, alignItems: "center" }}>
            <Play size={14} /> RUN
          </button>
          <button onClick={() => { setRunning(false); setStatus("Stopped"); }} style={{ padding: "6px 12px", background: "#dc2626", color: "#fff", border: 0, borderRadius: 6, cursor: "pointer", display: "flex", gap: 6, alignItems: "center" }}>
            <Square size={14} /> STOP
          </button>
        </div>
      </div>

      <div style={{ background: "#1e293b", padding: 16, borderRadius: 10, marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
          <span>Status: <strong>{status}</strong></span>
          <label>
            PID Gain (Kp): <strong>{kp.toFixed(1)}</strong>{" "}
            <input type="range" min="0.5" max="6" step="0.1" value={kp} onChange={(e) => setKp(parseFloat(e.target.value))} />
          </label>
        </div>
        <svg viewBox="0 0 700 250" style={{ width: "100%", background: "#0b1120", borderRadius: 8 }}>
          <line x1="40" y1="120" x2="660" y2="120" stroke="#334155" strokeDasharray="4 4" />
          <polyline fill="none" stroke="#eab308" strokeWidth="2.5" points="40,210 164,210 164,120 660,120" />
          {running && <polyline fill="none" stroke="#38bdf8" strokeWidth="3" points={svgPoints} />}
        </svg>
      </div>

      <div style={{ fontSize: 13, color: "#94a3b8" }}>
        الأصفر: إشارة الدخول (Step) | الأزرق: استجابة النظام (مرجع مقارنة مع Simulink).
      </div>
    </div>
  );
}
