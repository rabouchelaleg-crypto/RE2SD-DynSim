# RE2SD-DynSim — Technical Specification (Visual Block-Diagram & Multi-Domain Dynamic System Simulator)

**Module:** `re2sd-dynsim`  
**Stack:** **Java 21+** (Graph Compiler, ODE/Hybrid Solver & Co-Sim Engine) + **JavaScript ES Modules / React 18** (Block-Diagram Workbench & Oscilloscopes)  
**Standards & Literature:** Clean-room implementation grounded in published ODE/DAE numerical methods (Dormand-Prince, Hairer-Nørsett-Wanner, Tarjan SCC, Newton-Raphson), IEEE/IEC control systems conventions, and open JSON model interchange (`.re2sd-dyn.json`)

---

## 1. System Architecture

`RE2SD-DynSim` separates **deterministic numerical compilation and hybrid time-domain integration** (Java 21+) from **interactive visual block-diagram authoring and high-FPS waveform visualization** (JavaScript / React 18) over a WebSocket + REST bridge.

```
+-----------------------------------------------------------------------+
|  Frontend Workbench (JavaScript ES Modules / React 18 / Vite 6)       |
|  - SVG/Canvas2D Block-Diagram Editor (Pan/Zoom, Orthogonal Routing)   |
|  - Block Palette & Subsystem Tree    - Mask & Parameter Inspector     |
|  - High-FPS Oscilloscopes (uPlot)    - XY Phase Plots & Diagnostics   |
+-----------------------------------+-----------------------------------+
                                    | WebSocket (Binary/JSON Telemetry,
                                    |   Live Parameter Tuning, Step/Pause)
                                    | REST (Compile, Validate, Linearize,
                                    |   Load/Save .re2sd-dyn.json)
+-----------------------------------v-----------------------------------+
|  Backend Simulation Engine (Java 21+ / jdk.httpserver + Java-WebSocket|
|  +-----------------------------------------------------------------+  |
|  | Block-Diagram Compiler (Graph IR -> Execution Schedule)         |  |
|  |  - Subsystem Flattening & Mask Expression Evaluator             |  |
|  |  - Signal Dimension / Type & Multi-Rate Sample Time Propagation |  |
|  |  - JGraphT Tarjan SCC Algebraic-Loop Detector & DAG Topo-Sort   |  |
|  +--------------------------------+--------------------------------+  |
|                                   | Compiled Execution Plan           |
|  +--------------------------------v--------------------------------+  |
|  | Hybrid Time-Domain Solver Kernel                                |  |
|  |  - Hipparchus ODE (RK45, RK4, Euler, Adams-Bashforth, GBS)      |  |
|  |  - Zero-Crossing & Discrete Event Scheduler (EventHandler)      |  |
|  |  - EJML Newton-Raphson Algebraic-Loop & Linearization Solver    |  |
|  +--------------------------------+--------------------------------+  |
|                                   | Sync / Telemetry Bus              |
|  +--------------------------------v--------------------------------+  |
|  | Co-Simulation Bridges                                           |  |
|  |  - re2sd-plc (Virtual Plant %I/%Q Lock-Step Scan Sync)          |  |
|  |  - re2sd-math (Workspace Vars, Linearization, Signal Export)    |  |
|  |  - re2sd-solar (Irradiance Profiles, PV Array, MPPT/Inverter)   |  |
|  +-----------------------------------------------------------------+  |
+-----------------------------------------------------------------------+
```

### 1.1 REST & WebSocket Telemetry Protocol
- **REST Endpoints (`http://localhost:8084/api/dynsim/...`):**
  - `POST /models/compile` — Validates `.re2sd-dyn.json`, resolves sample rates, detects algebraic loops, and returns compiled port types, topological execution order, and diagnostics.
  - `POST /models/linearize` — Finds steady-state operating point $(x^*, u^*)$ and extracts $(A, B, C, D)$ state-space matrices via EJML central-difference Jacobians.
  - `POST /simulations/start` | `pause` | `resume` | `step` | `stop` — Controls solver lifecycle (`T_start`, `T_stop`, solver ID, tolerances).
  - `PUT /simulations/{id}/parameters` — Hot-updates tunable block gains/setpoints during live runs without recompiling topology.
- **WebSocket Streaming (`ws://localhost:8084/ws/dynsim/{simId}`):**
  - **Telemetry Frames:** Server buffers major-step samples in a lock-free ring buffer and emits batched frames at ~60 Hz (`16.6 ms` flush cadence) or per-major-step in single-step mode.
  - **Payload Format:** Compact JSON headers + typed Float64 binary frames (`[simTime, ch0, ch1, ..., chN]`) with optional LTTB (Largest-Triangle-Three-Buckets) server-side decimation when simulation step rates exceed `10 kHz`, preventing browser GC stalls while preserving visual peaks and discontinuities.
  - **Event & Diagnostic Frames:** Pushes zero-crossing event timestamps, algebraic-loop residual warnings, and solver step-size adaptation metrics.

---

## 2. Required Libraries & Open-Source Licenses

All dependencies strictly adhere to `e:\RE2SD-Sim\.agents\rules\java-js-only.md` (Java 21+ backend, pure JavaScript ES modules frontend, zero Python/C++/Rust/TypeScript) and are tracked in `NOTICE.md` / `LICENSE`.

### 2.1 Backend Dependencies (Maven — Java 21+)

| Artifact (`groupId:artifactId`) | Version | Role in `re2sd-dynsim` | License |
| :--- | :--- | :--- | :--- |
| `org.hipparchus:hipparchus-ode` | `3.1` | Dormand-Prince RK45/853, RK4, Euler, Adams-Bashforth, Gragg-Bulirsch-Stoer, `EventHandler` zero-crossing | `Apache-2.0` |
| `org.hipparchus:hipparchus-core` | `3.1` | Bracketed root-finding solvers (Pegasus/Brent) for event localization and math utilities | `Apache-2.0` |
| `org.jgrapht:jgrapht-core` | `1.5.2` | Directed graph model, `TopologicalOrderIterator` DAG scheduling, `TarjanStronglyConnectedComponents` | `EPL-2.0` / `LGPL-2.1-or-later` |
| `org.ejml:ejml-simple` (`ejml-core`, `ejml-ddense`) | `0.43.1` | Dense matrix arithmetic, state-space evaluation, linear solvers, and Newton-Raphson Jacobians | `Apache-2.0` |
| `com.fasterxml.jackson.core:jackson-databind` | `2.17.0` | `.re2sd-dyn.json` graph serialization, parameter schemas, and REST payloads | `Apache-2.0` |
| `org.java-websocket:Java-WebSocket` | `1.5.6` | Low-latency WebSocket server for 60 FPS oscilloscope streaming and live parameter tuning | `MIT` |
| `jdk.httpserver` (JDK 21 stdlib) | `21` | Embedded lightweight REST server without framework bloat | `GPL-2.0-with-classpath-exception` |
| `org.junit.jupiter:junit-jupiter` | `5.10.2` | Unit & numerical accuracy test suite (analytical ODE benchmarks, algebraic-loop convergence) | `EPL-2.0` |

### 2.2 Frontend Dependencies (npm — JavaScript ES Modules)

| Package | Version | Role in `re2sd-dynsim` | License |
| :--- | :--- | :--- | :--- |
| `react` & `react-dom` | `^18.3.1` | Component workbench UI, inspector forms, and state management | `MIT` |
| `vite` & `@vitejs/plugin-react` | `^6.0.5` / `^4.3.4` | ES module bundler and fast HMR dev server | `MIT` |
| `framer-motion` | `^11.15.0` | Subtle `150ms–200ms` ease-out panel, modal, and tab transitions per `design.md` | `MIT` |
| `lucide-react` | `^0.468.0` | Crisp 1.5px stroke engineering icons (clean-room UI, zero proprietary icons) | `ISC` |
| `uplot` | `^1.6.31` | Ultra-fast Canvas2D multi-channel time-series oscilloscopes (60+ FPS, 100k+ points) | `MIT` |
| `echarts` | `^5.5.1` | Interactive XY phase plots, step/frequency response overlays, and histogram diagnostics | `Apache-2.0` |

---

## 3. Block-Diagram Compiler & Hybrid Solver Engine

### 3.1 JSON Graph Intermediate Representation (`.re2sd-dyn.json`)
Every diagram is stored in a human-readable, deterministic JSON schema:
- **Blocks:** `id`, `type` (e.g., `continuous.integrator`), `label`, `position {x, y}`, `size {w, h}`, `sampleTime` (`0` = continuous, `> 0` = discrete $T_s$, `-1` = inherited, `-2` = triggered), `parameters` (numeric, matrix literal, or expression referencing workspace variables), `ports` (input/output IDs, dimensions, data types), and optional `mask` metadata.
- **Signals (Edges):** `id`, `srcBlock`, `srcPort`, `dstBlock`, `dstPort`, `signalName`, `width` (scalar `1`, vector `N`, or bus), `routingPoints`.
- **Subsystems:** Nested `ModelGraph` nodes with `Inport` / `Outport` boundary blocks and execution semantics (`VIRTUAL`, `ATOMIC`, `ENABLED`, `TRIGGERED`).

### 3.2 Compilation Pipeline (`DiagramCompiler`)
Before simulation starts, the Java compiler transforms the hierarchical JSON graph into an immutable `CompiledSimulationPlan`:

1. **Subsystem Flattening & Mask Evaluation:**
   - Virtual subsystems are flattened into unique hierarchical paths (`Plant/DC_Motor/Armature_Integrator`).
   - Masked subsystem initialization scripts evaluate scoped parameter expressions (using a sandboxed arithmetic/matrix expression evaluator) and bind resolved constants to child blocks.
   - Atomic, Enabled, and Triggered subsystems remain grouped as scheduled execution units with explicit enable/trigger control signals.
2. **Dimension & Type Propagation:**
   - Forward topological pass infers port dimensions (`scalar`, `vec[N]`, `mat[R,C]`, `bool`, `bus`) and rejects mismatched connections (e.g., connecting a `3x3` matrix into a scalar-only `Hysteresis` block) with exact block/port diagnostics.
3. **Multi-Rate Sample Time Propagation & Rate Transitions:**
   - Propagates explicit sample rates (`Ts = 0` continuous, `Ts > 0` discrete with phase offset `Toff`) across `-1` (inherited) blocks until fixed-point convergence.
   - Verifies rate boundaries: crossing from continuous (`Ts = 0`) to discrete (`Ts > 0`) inserts an implicit or explicit **Zero-Order Hold** boundary; crossing between discrete rates $T_{s1} \neq T_{s2}$ enforces deterministic integer-ratio scheduling or flags missing `Rate Transition` blocks.
   - Separates **Major Time Steps** (discrete updates, event logging, scope telemetry) from **Minor Time Steps** (continuous ODE RHS evaluations inside multi-stage integrators like RK45).
4. **Direct Feedthrough Analysis & Tarjan SCC Algebraic-Loop Detection:**
   - Each block declares per-port `hasDirectFeedthrough` (true if $y(t)$ depends instantaneously on $u(t)$ at the same time instant $t$).
     - *Non-direct-feedthrough blocks* (`Integrator`, `Unit Delay`, strictly proper `Transfer Function` with $\deg(N) < \deg(D)$, `State-Space` with $D = 0$, `Memory`) break algebraic cycles.
   - Build a **Direct-Feedthrough Dependency Graph** $G_{\text{df}} = (V, E_{\text{df}})$ using **JGraphT** (`DefaultDirectedGraph`).
   - Run `TarjanStronglyConnectedComponents`:
     - Any SCC with $|V_{\text{scc}}| > 1$, or $|V_{\text{scc}}| = 1$ with a direct-feedthrough self-loop, is flagged as an **Algebraic Loop** $\mathcal{L}_k$.
     - If `algebraicLoopMode == ERROR`, compilation fails and highlights all blocks/wires in $\mathcal{L}_k$ in **Danger Red (`#DC2626`)**.
     - If `algebraicLoopMode == SOLVE`, $\mathcal{L}_k$ is wrapped in an `AlgebraicLoopSuperNode` with tear variables $\mathbf{z}$ satisfying $\mathbf{F}(\mathbf{z}) = \mathbf{z} - \Phi(\mathbf{z}) = \mathbf{0}$.
5. **Topological DAG Sorting:**
   - Condense all SCCs into super-nodes, forming a guaranteed DAG $G_{\text{cond}}$.
   - Execute JGraphT `TopologicalOrderIterator` on $G_{\text{cond}}$ to generate a flat, zero-allocation array of `ExecutionStep` instructions for fast per-step evaluation.

### 3.3 Algebraic-Loop Newton-Raphson Solver (EJML)
Inside each `AlgebraicLoopSuperNode` at time $t$ (for both major and minor steps):
- Warm-start tear vector $\mathbf{z}^{(0)}$ from the previous converged time step (or initial guess $\mathbf{0}$ at $t_0$).
- Iterate up to `maxIterations` (default `50`):
  1. Evaluate the loop body $\Phi(\mathbf{z}^{(k)})$ and residual $\mathbf{r}^{(k)} = \mathbf{z}^{(k)} - \Phi(\mathbf{z}^{(k)})$.
  2. If $\|\mathbf{r}^{(k)}\|_\infty < \varepsilon_{\text{tol}}$ (default `1e-9`), accept $\mathbf{z}^{(k)}$.
  3. Compute Jacobian $J = I - \frac{\partial \Phi}{\partial \mathbf{z}}$ via central/forward finite differences (stored in EJML `DMatrixRMaj`).
  4. Solve $J \Delta \mathbf{z} = -\mathbf{r}^{(k)}$ using EJML `LinearSolverFactory_DDRM.lu(...)` (with SVD/Moore-Penrose fallback for near-singular Jacobians).
  5. Apply backtracking Armijo line search $\mathbf{z}^{(k+1)} = \mathbf{z}^{(k)} + \alpha \Delta \mathbf{z}$ ($\alpha \in \{1, 0.5, 0.25, \dots\}$) to ensure monotonic residual decrease.
  6. If divergence persists, throw `SolverConvergenceException` with loop ID and residual norm.

### 3.4 Fixed-Step & Variable-Step ODE Solvers (Hipparchus ODE)
The continuous state vector $\mathbf{y}(t) \in \mathbb{R}^{n_c}$ collects states from all continuous blocks (`Integrator`, `Transfer Function`, `State-Space`, `PID`). The compiled model implements Hipparchus `OrdinaryDifferentialEquation`:
$$\dot{\mathbf{y}}(t) = \mathbf{f}(t, \mathbf{y}(t), \mathbf{u}_{\text{discrete}}(t))$$

| Solver Mode | Hipparchus Class | Order & Step Control | Best Use Case |
| :--- | :--- | :--- | :--- |
| **Euler** | `EulerIntegrator` | Fixed-step, 1st order | Fast real-time co-sim / educational baseline |
| **RK4** | `ClassicalRungeKuttaIntegrator` | Fixed-step, 4th order | Fixed-step hardware-in-the-loop & PLC coupling |
| **RK45 (Default)** | `DormandPrince54Integrator` | Variable-step 5(4), adaptive `absTol`/`relTol` | General-purpose non-stiff dynamic systems |
| **DOP853** | `DormandPrince853Integrator` | Variable-step 8(5,3) | High-precision orbital/mechanical simulations |
| **Adams-Bashforth** | `AdamsBashforthIntegrator` | Variable-order multistep | Smooth, computationally expensive block graphs |
| **Gragg-Bulirsch-Stoer** | `GraggBulirschStoerIntegrator` | Extrapolation variable-step | High-accuracy smooth continuous systems |

### 3.5 Zero-Crossing & Hybrid Event Handling
Discontinuous blocks (`Step`, `Saturation`, `Dead Zone`, `Hysteresis/Relay`, `Switch`, `Relational Operator`, `Integrator` reset, `Triggered Subsystem`) register Hipparchus `ODEEventHandler` instances with continuous switching functions $g_j(t, \mathbf{y})$:
1. During integration from $t_n$ to $t_{n+1}$, Hipparchus monitors sign changes in $g_j(t, \mathbf{y})$.
2. Upon sign change, a bracketed root finder (`PegasusSolver` / `BracketingNthOrderBrentSolver`, tolerance `1e-10 s`) locates the exact crossing instant $t^* \in [t_n, t_{n+1}]$.
3. The integrator advances cleanly to $t^*$, emits a **Major Step** telemetry sample at $t^*_-$ and $t^*_+$, flips the block's discrete mode flag (`Action.RESET_DERIVATIVES` or `Action.RESET_STATE`), and restarts integration cleanly without step-size collapse or chattering.
4. Discrete sample times ($t_k = k T_s + T_{\text{off}}$) are likewise scheduled as exact time-event breakpoints so fixed-rate controllers never drift relative to variable-step continuous plants.

---

## 4. Standard Block Libraries & Functionalities

Every block specifies port types, direct-feedthrough behavior (`DF`), zero-crossing support (`ZC`), and tunable parameters.

### 4.1 Sources
- **`Step`:** Outputs `initialValue` for $t < t_{\text{step}}$ and `finalValue` for $t \ge t_{\text{step}}$. Registers exact time event at $t_{\text{step}}$. (`DF: No`, `ZC: Time Event`)
- **`Sine Wave`:** $y(t) = A \sin(\omega t + \phi) + b$. Continuous or discrete sample mode. (`DF: No`)
- **`Ramp`:** $y(t) = y_0 + m \cdot \max(0, t - t_{\text{start}})$. Registers event at $t_{\text{start}}$. (`DF: No`, `ZC: Time Event`)
- **`Chirp`:** Swept-frequency sinusoid from $f_0$ to $f_1$ over $[0, T_{\text{target}}]$ with linear or logarithmic frequency modulation. (`DF: No`)
- **`PRBS` (Pseudo-Random Binary Sequence):** Deterministic maximal-length LFSR generator (configurable order $n \in [2..31]$, seed, low/high levels, clock period $T_s$) for system identification. (`DF: No`)
- **`From RE2SD-Math`:** Imports time-series arrays, parameter vectors, or 2D matrices directly from a `re2sd-math` workspace session via REST/IPC with linear or ZOH interpolation. (`DF: No`)

### 4.2 Math & Matrix (EJML-Accelerated)
- **`Gain`:** $y = K u$ supporting scalar gain, element-wise vector scaling, or matrix multiplication ($K \cdot u$ / $u \cdot K$). (`DF: Yes`)
- **`Sum / Add`:** Configurable sign string (e.g., `++-`) over scalar/vector/matrix inputs with dimension broadcasting. (`DF: Yes`)
- **`Product / Divide`:** Element-wise or matrix product/division (`*` and `/`), with zero-divisor protection diagnostics. (`DF: Yes`)
- **`Math Function`:** `sin`, `cos`, `tan`, `asin`, `acos`, `atan2`, `exp`, `ln`, `log10`, `sqrt`, `pow`, `abs`, `sign` (`ZC` on `abs`/`sign`). (`DF: Yes`)
- **`Matrix Operations`:** `Matrix Multiply`, `Transpose`, `Inverse` (LU/SVD via EJML), `Determinant`, `Dot Product`, `Norm`. (`DF: Yes`)
- **`Min / Max`:** Computes element-wise or across-input extrema with optional zero-crossing detection on active index switch. (`DF: Yes`, `ZC: Optional`)

### 4.3 Continuous
- **`Integrator` ($\frac{1}{s}$):** Integrates $\dot{x} = u$ from initial state $x_0$ (internal or external port). Supports optional **external reset** (`rising`, `falling`, `either`) and **saturation clamping** $[x_{\min}, x_{\max}]$ with zero-crossing detection (`ZC: Yes`, `DF: No`).
- **`Derivative`:** Approximate differentiator via filtered transfer $\frac{s}{\tau_f s + 1}$ (default, noise-safe) or exact finite difference $(u_k - u_{k-1})/\Delta t$ with diagnostic warning. (`DF: Filtered=No / Raw=Yes`)
- **`Transfer Function` ($H(s)$):** $H(s) = \frac{b_m s^m + \dots + b_0}{a_n s^n + \dots + a_0}$ ($m \le n$). Automatically normalized and converted via **EJML** into controllable canonical state-space $(A, B, C, D)$. (`DF: Yes` iff $m = n$)
- **`State-Space`:** Continuous LTI system $\dot{\mathbf{x}} = A\mathbf{x} + B\mathbf{u},\; \mathbf{y} = C\mathbf{x} + D\mathbf{u}$ evaluated with EJML matrix ops; supports initial state $\mathbf{x}_0$. (`DF: Yes` iff $D \neq 0$)
- **`PID Controller`:** Configurable P, I, D, or PID with ideal/parallel topology, derivative filter coefficient $N$ ($\frac{D N s}{s + N}$), output saturation limits, and anti-windup (`None`, `Clamping`, or `Back-Calculation` $K_b$). (`DF: Yes` if $P \neq 0$ or $D \neq 0$)

### 4.4 Discrete
- **`Unit Delay` ($z^{-1}$):** Holds $y[k] = x[k]$, updates $x[k+1] = u[k]$ at discrete sample instants $T_s$ from initial condition $x_0$. Breaks discrete algebraic loops. (`DF: No`)
- **`Zero-Order Hold (ZOH)`:** Samples continuous input every $T_s$ and holds constant output across $[k T_s, (k+1) T_s)$. (`DF: No`)
- **`Discrete Transfer Function` ($H(z)$):** $H(z) = \frac{b_0 + b_1 z^{-1} + \dots}{1 + a_1 z^{-1} + \dots}$ realized in Direct Form II Transposed. (`DF: Yes` iff $b_0 \neq 0$)
- **`Discrete Integrator`:** Supports `Forward Euler` ($y[k] = y[k-1] + T_s u[k-1]$), `Backward Euler`, and `Trapezoidal (Tustin)` accumulation with limits and reset. (`DF: Forward=No`, `Backward/Trapezoidal=Yes`)
- **`Discrete State-Space`:** $\mathbf{x}[k+1] = A_d \mathbf{x}[k] + B_d \mathbf{u}[k],\; \mathbf{y}[k] = C_d \mathbf{x}[k] + D_d \mathbf{u}[k]$. (`DF: Yes` iff $D_d \neq 0$)

### 4.5 Nonlinear
- **`Saturation`:** $y = \min(u_{\max}, \max(u_{\min}, u))$ with zero-crossing events at $u = u_{\min}$ and $u = u_{\max}$. (`DF: Yes`, `ZC: Yes`)
- **`Dead Zone`:** Outputs $0$ for $u \in [u_{\text{low}}, u_{\text{high}}]$, and $u - u_{\text{high}}$ or $u - u_{\text{low}}$ outside, with zero-crossing events at boundaries. (`DF: Yes`, `ZC: Yes`)
- **`Hysteresis / Relay`:** Stateful switching block: switches to `onValue` when $u \ge u_{\text{on}}$ and to `offValue` when $u \le u_{\text{off}}$ ($u_{\text{off}} < u_{\text{on}}$), driven by exact zero-crossing events. (`DF: Yes`, `ZC: Yes`)
- **`Rate Limiter`:** Constrains $\frac{dy}{dt} \in [R_{\text{fall}}, R_{\text{rise}}]$ using continuous/discrete slew clamping. (`DF: No` in continuous mode / `Yes` with bounded step)
- **`1D / 2D Lookup Table`:** Breakpoint arrays $X$ (and $Y$) with output table $Z$; supports `Linear` and `Cubic Spline` interpolation plus `Clip` or `Linear Extrapolate` out-of-range modes. (`DF: Yes`)

### 4.6 Logic & Routing
- **`Relational Operator`:** `==`, `!=`, `<`, `<=`, `>`, `>=` producing boolean/0-1 output with zero-crossing detection. (`DF: Yes`, `ZC: Yes`)
- **`Logical Operator`:** `AND`, `OR`, `NAND`, `NOR`, `XOR`, `NOT` over boolean/numeric inputs. (`DF: Yes`)
- **`Switch`:** 3-input router (`u1`, `ctrl`, `u3`) outputting `u1` when `ctrl >= threshold` (or `> threshold` / `!= 0`) else `u3`, with zero-crossing event at threshold. (`DF: Yes`, `ZC: Yes`)
- **`Multiport Switch`:** 1-based or 0-based indexed routing across $N$ data ports. (`DF: Yes`)
- **`Mux / Demux`:** Combines scalar/vector signals into a contiguous vector or splits a vector back into named outputs. (`DF: Yes`)
- **`Bus Creator / Bus Selector`:** Packs heterogeneous named signals into structured hierarchical buses without flattening signal names. (`DF: Yes`)
- **`Goto / From`:** Scoped (`LOCAL`, `SCOPED`, `GLOBAL`) virtual wire labels to eliminate visual clutter across large diagrams. (`DF: Pass-through`)

### 4.7 Sinks
- **`Scope`:** Multi-channel high-FPS time-series oscilloscope streamed over WebSocket to `uPlot`, supporting trigger edge capture, delta cursors ($\Delta t, \Delta y$), auto-scale, and CSV/JSON export. (`DF: Terminal`)
- **`XY Plot`:** Plots channel $Y(t)$ against $X(t)$ in real time (phase-plane portraits, limit cycles, PV I-V curves) via ECharts. (`DF: Terminal`)
- **`Display`:** Live formatted numeric/matrix readout on the diagram and inspector. (`DF: Terminal`)
- **`To RE2SD-Math`:** Pushes logged simulation time vector `t` and signal matrices into the `re2sd-math` workspace for FFT, Bode fitting, and post-processing. (`DF: Terminal`)

---

## 5. Co-Simulation Bridges

`RE2SD-DynSim` exposes a unified `CoSimBridge` SPI in Java so domain modules couple cleanly without breaking solver determinism.

### 5.1 `re2sd-plc` Bridge (Virtual Plant Closed-Loop Co-Simulation)
- **Role:** `re2sd-dynsim` models continuous physical plant dynamics (e.g., thermal tank, motor drive, conveyor mechanics, water pumping station) while `re2sd-plc` executes deterministic IEC 61131-3 ST/LD or IEC 60848 GRAFCET control logic.
- **Synchronization:** Lock-step master-slave cycle at the PLC scan period $T_{\text{scan}}$ (e.g., `10 ms`).
  1. `re2sd-dynsim` integrates the plant from $t_k$ to $t_k + T_{\text{scan}}$ using ZOH-frozen actuator values from `%Q`.
  2. At $t_k + T_{\text{scan}}$, `PLC Plant Interface` blocks sample continuous sensor states (scaling `REAL`/`INT`/`BOOL` into `%I` / `%IW` addresses) and invoke one deterministic `PlcCpuEngine.scan()` cycle.
  3. Updated `%Q` / `%QW` outputs are latched back into `re2sd-dynsim` for the next scan interval.
- **Transport:** In-process JVM interface when co-hosted, or local WebSocket/JSON-RPC bridge when running as standalone microservices.

### 5.2 `re2sd-math` Bridge (Parameter Workspace & Linearization)
- **Parameter Workspace Sync:** Blocks resolve symbolic expressions (e.g., `Kp = 2.4 * zeta * wn`) by querying `re2sd-math` workspace variables/matrices over REST (`GET /api/math/workspace/{sessionId}`) prior to compilation.
- **Trim & Linearization Pipeline:**
  1. User marks linearization Input Perturbation (`u_lin`) and Output Measurement (`y_lin`) points on the diagram.
  2. Backend solves $\mathbf{f}(t_0, \mathbf{x}^*, \mathbf{u}^*) = \mathbf{0}$ (trim) via damped Newton/Levenberg-Marquardt if requested.
  3. Computes central finite-difference Jacobians $(A, B, C, D)$ via EJML and exports the LTI system object directly to `re2sd-math` for Bode, Nyquist, Root-Locus, and pole-zero stability analysis.
- **Signal Exchange:** `From RE2SD-Math` / `To RE2SD-Math` blocks exchange time-stamped vectors seamlessly.

### 5.3 `re2sd-solar` Bridge (MPPT & Inverter Control)
- **Coupled Renewable Energy Simulation:**
  - `PV Array Source` block queries `re2sd-solar` single-diode/five-parameter cell physics ($I_{\text{ph}}, I_0, R_s, R_{sh}, n$) given live irradiance $G(t)$ ($\text{W/m}^2$) and cell temperature $T_{\text{cell}}(t)$ ($^\circ\text{C}$) profiles.
  - Closed-loop control blocks in `re2sd-dynsim` implement **Perturb & Observe (P&O)** and **Incremental Conductance MPPT**, DC-DC Boost converter average/switched dynamics, **PLL** grid phase locking, and $dq$-frame PI inverter current controllers driving an LCL grid filter.
  - Enables real-time verification of MPPT tracking efficiency, DC-link voltage ripple, and grid THD under cloud-transient irradiance steps.

---

## 6. Frontend Workbench UI & Clean-Room IP Compliance

### 6.1 Unified 4-Zone Workbench Layout (Aligned with `design.md`)
All UI components are written in **pure JavaScript ES modules** (React 18 + Vite 6, zero TypeScript), styled with the **RE2SD-Sim** token palette (`Inter` UI font + `JetBrains Mono` with `tabular-nums` for parameters, sample times, and probe values):

1. **Top Command Bar (`44px`):**
   - RE2SD-Sim logo and active module switcher (`DynSim` highlighted in `--color-solar-500` `#EAB308`).
   - File actions (`New`, `Open .re2sd-dyn.json`, `Save`, `Export Signals`).
   - Quick Simulation Controls: Solver dropdown (`RK45`, `RK4`, `Euler`, `Adams`, `GBS`), Stop Time (`T_stop`), and `BUILD` (`--color-hydro-600` `#0284C7`) | `RUN` (`--color-eco-600` `#4D7C0F`) | `PAUSE` (`--color-solar-500` `#EAB308`) | `STEP` | `STOP` (`--color-danger-600` `#DC2626`).
2. **Left Block Library & Model Browser (`260px`, collapsible):**
   - Searchable categorized Block Palette (`Sources`, `Continuous`, `Discrete`, `Math & Matrix`, `Nonlinear`, `Logic & Routing`, `Sinks`, `Co-Sim Bridges`) with drag-and-drop onto the canvas.
   - Hierarchical Subsystem Tree and active Signal Probe list.
3. **Center Interactive Block-Diagram Canvas (`flex: 1`):**
   - **SVG + Canvas2D Hybrid Viewport:** Crisp vector blocks, port direction triangles, subsystem drill-down breadcrumbs (`Root > Solar_Inverter > MPPT_Loop`), snap-to-grid, orthogonal Manhattan wire auto-routing, and smooth 60 FPS pan/zoom.
   - **Live Visual Feedback:** Sample-time color coding (continuous in `--color-hydro-500` `#0EA5E9`, discrete in `--color-eco-500` `#65A30D`, algebraic-loop errors in `--color-danger-600` `#DC2626`), plus optional live value badges on wires.
4. **Right Inspector & Bottom Scope/Diagnostics Console (`280px` / `180px`, collapsible):**
   - **Right Inspector:** Context-sensitive Block Parameter & Mask Dialog editor, Solver Tolerance config (`absTol`, `relTol`, `maxStep`), and Linearization tool.
   - **Bottom Console (Multi-Tab):**
     - `Oscilloscope`: High-FPS `uPlot` multi-channel viewer with pause-on-trigger, zoom, and delta cursors.
     - `XY Phase Plot`: `ECharts` phase-portrait and I-V curve visualizer.
     - `Diagnostics & Algebraic Loops`: Clickable compiler/solver messages linking directly to offending blocks.
     - `Co-Sim Monitor`: Live `%I/%Q` tag values (`re2sd-plc`) and workspace bindings (`re2sd-math`, `re2sd-solar`).
- **Motion Discipline (`framer-motion`):** Strictly `150ms–200ms` ease-out transitions for collapsible sidebars, tab underlines, and mask modals; never applied to 60 FPS `uPlot` canvases or block-diagram pan/zoom transforms.

### 6.2 Clean-Room IP & Non-Plagiarism Guarantees
1. **Clean-Room Algorithms:** All graph compilation, Tarjan SCC loop tearing, Newton-Raphson solving, and hybrid event integration are implemented cleanly from published academic textbooks and open-source Java math libraries (`Hipparchus`, `JGraphT`, `EJML`) without decompilation or reverse-engineering of proprietary binary model formats.
2. **Zero Proprietary Assets:** All block symbols, SVG stencils, and workbench icons are original clean-room vectors paired with `lucide-react` (`ISC`) icons; no proprietary icons, splash screens, or layouts are copied.
3. **Trademark & Naming Compliance:** `RE2SD-DynSim` uses neutral domain terminology (*Visual Block-Diagram Simulation*, *State-Space*, *Zero-Order Hold*, *Dormand-Prince RK45*) and open `.re2sd-dyn.json` files—never adopting trademarked commercial product names or file extensions in the UI or codebase.
4. **License Hygiene:** Every Maven and npm dependency license (`Apache-2.0`, `MIT`, `ISC`, `EPL-2.0`, `LGPL-2.1-or-later`) is recorded in `NOTICE.md`.
