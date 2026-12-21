import React, { useMemo, useRef, useState } from "react";
import { Play, Square, Hammer, Plus, Trash2, Link2, Download, Upload } from "lucide-react";

const BLOCK_TEMPLATES = [
  { type: "Step", label: "Step", params: { stepTime: 1, finalValue: 1 } },
  { type: "Sum", label: "Sum (+-)", params: { signs: "+-" } },
  { type: "Gain", label: "Gain", params: { gain: 2 } },
  { type: "PID", label: "PID", params: { kp: 2, ki: 1, kd: 0.2 } },
  { type: "Integrator", label: "Integrator (1/s)", params: { initial: 0 } },
  { type: "Scope", label: "Scope", params: {} }
];

function rk45Step(f, t, y, h) {
  const k1 = f(t, y);
  const k2 = f(t + 0.25 * h, y + 0.25 * h * k1);
  const k3 = f(t + 0.375 * h, y + (3 / 32) * h * k1 + (9 / 32) * h * k2);
  const k4 = f(t + (12 / 13) * h, y + (1932 / 2197) * h * k1 - (7200 / 2197) * h * k2 + (7296 / 2197) * h * k3);
  const k5 = f(t + h, y + (439 / 216) * h * k1 - 8 * h * k2 + (3680 / 513) * h * k3 - (845 / 4104) * h * k4);
  const k6 = f(t + 0.5 * h, y - (8 / 27) * h * k1 + 2 * h * k2 - (3544 / 2565) * h * k3 + (1859 / 4104) * h * k4 - (11 / 40) * h * k5);
  return y + h * ((25 / 216) * k1 + (1408 / 2565) * k3 + (2197 / 4104) * k4 - 0.2 * k5 + (1 / 50) * k6);
}

function simulateDiagram(blocks, wires, duration = 6, dt = 0.05) {
  const stepBlock = blocks.find((b) => b.type === "Step");
  const gainBlock = blocks.find((b) => b.type === "Gain");
  const pidBlock = blocks.find((b) => b.type === "PID");
  const intBlock = blocks.find((b) => b.type === "Integrator");

  const hasFeedback = wires.some((w) => {
    const src = blocks.find((b) => b.id === w.from);
    const dst = blocks.find((b) => b.id === w.to);
    return (src?.type === "Integrator" || src?.type === "PID") && dst?.type === "Sum";
  });

  const stepTime = stepBlock?.params?.stepTime ?? 1;
  const finalValue = stepBlock?.params?.finalValue ?? 1;
  const gain = gainBlock?.params?.gain ?? 1;
  const kp = pidBlock?.params?.kp ?? 2;
  const ki = pidBlock?.params?.ki ?? 1;
  const kd = pidBlock?.params?.kd ?? 0.2;

  let y = intBlock?.params?.initial ?? 0;
  let integral = 0;
  let prevErr = 0;

  const points = [];
  for (let t = 0; t <= duration; t += dt) {
    const u = t >= stepTime ? finalValue : 0;
    const err = hasFeedback ? u - y : u;

    let control = err * gain;
    if (pidBlock) {
      integral += err * dt;
      const deriv = (err - prevErr) / dt;
      control = kp * err + ki * integral + kd * deriv;
      prevErr = err;
    }

    if (intBlock) {
      const rhs = (_time, state) => control - 0.3 * state;
      y = rk45Step(rhs, t, y, dt);
      points.push({ t: Number(t.toFixed(2)), u, y: Number(y.toFixed(3)) });
    } else {
      points.push({ t: Number(t.toFixed(2)), u, y: Number(control.toFixed(3)) });
    }
  }
  return points;
}

export default function App() {
  const fileInputRef = useRef(null);
  const [blocks, setBlocks] = useState([
    { id: "b1", type: "Step", label: "Step", x: 50, y: 110, params: { stepTime: 1, finalValue: 1 } },
    { id: "b2", type: "Sum", label: "Sum", x: 200, y: 110, params: { signs: "+-" } },
    { id: "b3", type: "PID", label: "PID", x: 350, y: 110, params: { kp: 2, ki: 1, kd: 0.2 } },
    { id: "b4", type: "Integrator", label: "1/s", x: 500, y: 110, params: { initial: 0 } },
    { id: "b5", type: "Scope", label: "Scope", x: 660, y: 110, params: {} }
  ]);
  const [wires, setWires] = useState([
    { id: "w1", from: "b1", to: "b2" },
    { id: "w2", from: "b2", to: "b3" },
    { id: "w3", from: "b3", to: "b4" },
    { id: "w4", from: "b4", to: "b5" },
    { id: "w5", from: "b4", to: "b2" }
  ]);
  const [connectMode, setConnectMode] = useState(false);
  const [pendingFrom, setPendingFrom] = useState(null);
  const [selectedId, setSelectedId] = useState("b3");
  const [status, setStatus] = useState("Ready (PID + RK45)");
  const [draggingId, setDraggingId] = useState(null);
  const [data, setData] = useState(() => simulateDiagram(blocks, wires));

  const selectedBlock = useMemo(
    () => blocks.find((b) => b.id === selectedId) || null,
    [blocks, selectedId]
  );

  const addBlock = (tpl) => {
    const id = "b" + Date.now();
    setBlocks((prev) => [
      ...prev,
      { id, type: tpl.type, label: tpl.label, x: 120 + (prev.length % 4) * 90, y: 220, params: { ...tpl.params } }
    ]);
    setSelectedId(id);
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    setBlocks((prev) => prev.filter((b) => b.id !== selectedId));
    setWires((prev) => prev.filter((w) => w.from !== selectedId && w.to !== selectedId));
    setSelectedId(null);
  };

  const updateParam = (key, value) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === selectedId ? { ...b, params: { ...b.params, [key]: Number(value) } } : b))
    );
  };

  const handlePointerMove = (e) => {
    if (!draggingId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(20, Math.min(rect.width - 120, e.clientX - rect.left - 50));
    const y = Math.max(20, Math.min(rect.height - 80, e.clientY - rect.top - 25));
    setBlocks((prev) => prev.map((b) => (b.id === draggingId ? { ...b, x, y } : b)));
  };

  const handleBlockClick = (id) => {
    if (!connectMode) return;
    if (!pendingFrom) {
      setPendingFrom(id);
      setStatus(`Select target block for wire from ${id}`);
    } else if (pendingFrom !== id) {
      setWires((prev) => [...prev, { id: "w" + Date.now(), from: pendingFrom, to: id }]);
      setPendingFrom(null);
      setStatus("Wire added");
    }
  };

  const handleSaveJson = () => {
    const payload = { schema: "re2sd-dyn.json", version: "0.2", blocks, wires };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "model.re2sd-dyn.json";
    a.click();
    URL.revokeObjectURL(url);
    setStatus("Saved model.re2sd-dyn.json");
  };

  const handleLoadJson = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.blocks) && Array.isArray(parsed.wires)) {
          setBlocks(parsed.blocks);
          setWires(parsed.wires);
          setData(simulateDiagram(parsed.blocks, parsed.wires));
          setStatus(`Loaded ${file.name}`);
        }
      } catch {
        setStatus("Invalid JSON file");
      }
    };
    reader.readAsText(file);
  };

  const handleBuild = () => setStatus(`Built (${blocks.length} blocks, ${wires.length} wires)`);
  const handleRun = () => {
    setStatus("Running PID + RK45");
    setData(simulateDiagram(blocks, wires));
    setTimeout(() => setStatus("Completed"), 120);
  };
  const handleStop = () => {
    setPendingFrom(null);
    setStatus("Stopped");
  };

  const maxVal = Math.max(1.5, ...data.map((p) => Math.max(Math.abs(p.u), Math.abs(p.y))));
  const toSvgPoints = (key) =>
    data
      .map((p, i) => {
        const x = (i / Math.max(1, data.length - 1)) * 680 + 20;
        const y = 145 - (p[key] / maxVal) * 115;
        return `${x},${y}`;
      })
      .join(" ");

  return (
    <div style={{ minHeight: "100vh", background: "#0f172a", color: "#e2e8f0", fontFamily: "sans-serif", display: "flex", flexDirection: "column" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", background: "#1e293b", borderBottom: "1px solid #334155", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <strong>RE2SD-DynSim</strong>
          <span style={{ fontSize: 12, color: "#94a3b8" }}>Simulink-Style Workbench</span>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, color: "#38bdf8", marginRight: 6 }}>Status: {status}</span>
          <button onClick={handleSaveJson} style={btn("#0f766e")}><Download size={14} /> Save JSON</button>
          <button onClick={() => fileInputRef.current?.click()} style={btn("#475569")}><Upload size={14} /> Load JSON</button>
          <input ref={fileInputRef} type="file" accept=".json" onChange={handleLoadJson} style={{ display: "none" }} />
          <button onClick={() => { setConnectMode((v) => !v); setPendingFrom(null); }} style={btn(connectMode ? "#7c3aed" : "#334155")}>
            <Link2 size={14} /> {connectMode ? "WIRE: ON" : "WIRE"}
          </button>
          <button onClick={handleBuild} style={btn("#0284c7")}><Hammer size={14} /> BUILD</button>
          <button onClick={handleRun} style={btn("#16a34a")}><Play size={14} /> RUN</button>
          <button onClick={handleStop} style={btn("#dc2626")}><Square size={14} /> STOP</button>
        </div>
      </header>

      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <aside style={{ width: 190, background: "#1e293b", padding: 12, borderRight: "1px solid #334155" }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Library Browser</div>
          {BLOCK_TEMPLATES.map((tpl) => (
            <button
              key={tpl.type}
              onClick={() => addBlock(tpl)}
              style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", marginBottom: 6, background: "#0f172a", color: "#e2e8f0", border: "1px solid #334155", borderRadius: 6, cursor: "pointer" }}
            >
              <span>{tpl.label}</span>
              <Plus size={14} />
            </button>
          ))}
        </aside>

        <main
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDraggingId(null)}
          style={{ position: "relative", flex: 1, backgroundImage: "radial-gradient(#334155 1px, transparent 1px)", backgroundSize: "20px 20px", overflow: "hidden" }}
        >
          <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
            {wires.map((w) => {
              const src = blocks.find((b) => b.id === w.from);
              const dst = blocks.find((b) => b.id === w.to);
              if (!src || !dst) return null;
              const isFeedback = src.x > dst.x;
              const x1 = src.x + 100;
              const y1 = src.y + 25;
              const x2 = dst.x;
              const y2 = dst.y + 25;
              const d = isFeedback
                ? `M ${x1} ${y1} L ${x1 + 16} ${y1} L ${x1 + 16} ${y1 + 65} L ${x2 - 16} ${y1 + 65} L ${x2 - 16} ${y2} L ${x2} ${y2}`
                : `M ${x1} ${y1} L ${(x1 + x2) / 2} ${y1} L ${(x1 + x2) / 2} ${y2} L ${x2} ${y2}`;
              return <path key={w.id} d={d} fill="none" stroke={isFeedback ? "#f59e0b" : "#38bdf8"} strokeWidth="2" />;
            })}
          </svg>

          {blocks.map((b) => (
            <div
              key={b.id}
              onClick={() => handleBlockClick(b.id)}
              onPointerDown={(e) => {
                e.stopPropagation();
                setSelectedId(b.id);
                if (!connectMode) setDraggingId(b.id);
              }}
              style={{
                position: "absolute",
                left: b.x,
                top: b.y,
                width: 100,
                height: 50,
                background: pendingFrom === b.id ? "#6d28d9" : selectedId === b.id ? "#0369a1" : "#1e293b",
                border: `2px solid ${selectedId === b.id ? "#7dd3fc" : "#64748b"}`,
                borderRadius: 6,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: connectMode ? "crosshair" : "grab",
                userSelect: "none",
                fontSize: 13,
                fontWeight: 600
              }}
            >
              {b.type === "Gain" ? `K = ${b.params.gain ?? 1}` : b.label}
            </div>
          ))}
        </main>

        <aside style={{ width: 230, background: "#1e293b", padding: 12, borderLeft: "1px solid #334155" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <strong style={{ fontSize: 13 }}>Inspector</strong>
            {selectedBlock && (
              <button onClick={deleteSelected} style={{ background: "transparent", color: "#f87171", border: "none", cursor: "pointer" }}>
                <Trash2 size={15} />
              </button>
            )}
          </div>
          {!selectedBlock ? (
            <div style={{ fontSize: 12, color: "#94a3b8" }}>اختر بلوكاً لتعديل قيمه.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>Type: {selectedBlock.type}</div>
              {Object.entries(selectedBlock.params || {}).map(([k, v]) => (
                <label key={k} style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                  {k}
                  <input
                    type="number"
                    step="0.2"
                    value={v}
                    onChange={(e) => updateParam(k, e.target.value)}
                    style={{ padding: 6, background: "#0f172a", color: "#fff", border: "1px solid #475569", borderRadius: 4 }}
                  />
                </label>
              ))}
            </div>
          )}
        </aside>
      </div>

      <section style={{ height: 200, background: "#020617", borderTop: "1px solid #334155", padding: 10 }}>
        <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 4 }}>Scope (أصفر: Step `u` ، أزرق: PID + RK45 Output `y`)</div>
        <svg width="720" height="170" style={{ maxWidth: "100%" }}>
          <polyline fill="none" stroke="#facc15" strokeWidth="2" points={toSvgPoints("u")} />
          <polyline fill="none" stroke="#38bdf8" strokeWidth="2" points={toSvgPoints("y")} />
        </svg>
      </section>
    </div>
  );
}

function btn(bg) {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    padding: "6px 10px",
    background: bg,
    color: "#fff",
    border: "none",
    borderRadius: 5,
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 600
  };
}
