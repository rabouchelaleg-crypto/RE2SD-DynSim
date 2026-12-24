# RE2SD-DynSim

An interactive web-based dynamic simulation workbench within the **RE2SD** platform, inspired by **Simulink** block diagrams for building control loops and inspecting system responses directly in the browser.

## Current Features
- **Library Browser:** Add core blocks (`Step`, `Sum`, `Gain`, `PID`, `TransferFcn`, `Integrator`, `Scope`).
- **Interactive Canvas:** Drag blocks, connect signals with `WIRE` mode, and visualize feedback loops.
- **Inspector:** Edit parameters for the selected block (`kp`, `ki`, `kd` for `PID`; `num`, `tau` for `TransferFcn` `K/(τs+1)`).
- **Time Controls:** Configure stop time (`T_stop`) and integration step (`dt`) from the top bar.
- **Initial Solver:** Compute time-domain responses using a simplified `RK45` step routine.
- **Save / Load:** Export and import diagrams and settings as `.re2sd-dyn.json`.
- **Scope Metrics:** Plot `u` and `y` with live `Max y`, `Final y`, and `Err` readouts for quick comparison.

## Run Locally
```bash
cd frontend
npm install
npm run dev
