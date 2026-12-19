// Start the local TRADEX servers without keeping a terminal open.
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const net = require("node:net");
const { spawn, spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const backend = path.join(root, "backend");
const frontend = path.join(root, "frontend");
const runtime = path.join(root, ".runtime");
const windows = process.platform === "win32";
const venv = path.join(backend, ".venv");
let python = path.join(venv, windows ? "Scripts/python.exe" : "bin/python");
if (!fs.existsSync(python)) throw new Error("Create backend/.venv and install requirements as described in README.md.");
// Windows venv executables are launchers. Run the base interpreter with the
// venv's packages so the detached server has its own process lifetime.
const env = { ...process.env, PYTHONNOUSERSITE: "1" };
if (windows) {
  const cfg = fs.readFileSync(path.join(venv, "pyvenv.cfg"), "utf8");
  const home = cfg.match(/^home\s*=\s*(.+)$/m)?.[1]?.trim();
  const base = home && path.join(home, "python.exe");
  if (base && fs.existsSync(base)) {
    python = base;
    env.PYTHONPATH = path.join(venv, "Lib", "site-packages") + (env.PYTHONPATH ? path.delimiter + env.PYTHONPATH : "");
  }
}
fs.mkdirSync(runtime, { recursive: true });
for (const dir of [backend, frontend]) {
  const actual = path.join(dir, ".env");
  if (!fs.existsSync(actual)) fs.copyFileSync(path.join(dir, ".env.example"), actual);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function get(port, route) {
  return new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: route, timeout: 3000 }, (res) => {
      let body = "";
      res.on("data", (part) => { body += part; });
      res.on("end", () => resolve(res.statusCode === 200 ? body : ""));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(""));
  });
}
function listening(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    socket.on("connect", () => { socket.destroy(); resolve(true); });
    socket.on("error", () => resolve(false));
  });
}
async function ready(port, route, match) {
  const body = await get(port, route);
  return body.includes(match);
}
function launch(name, exe, args, cwd, extraEnv = process.env) {
  const fd = fs.openSync(path.join(runtime, name + ".log"), "a");
  const child = spawn(exe, args, { cwd, env: extraEnv, detached: true, windowsHide: true, stdio: ["ignore", fd, fd] });
  fs.closeSync(fd);
  child.on("error", (err) => console.error(name, err.message));
  child.unref();
  return child;
}
async function wait(port, route, match, child) {
  for (let i = 0; i < 120; i++) {
    if (await ready(port, route, match)) return;
    if (child.exitCode !== null) throw new Error("Server exited. Check .runtime logs.");
    await sleep(500);
  }
  throw new Error("Server did not become ready. Check .runtime logs.");
}
async function main() {
  const pids = {};
  if (!(await ready(8000, "/api/health", '"service":"TRADEX API"'))) {
    if (await listening(8000)) throw new Error("Port 8000 belongs to another service.");
    const migration = spawnSync(python, ["-m", "alembic", "upgrade", "head"], { cwd: backend, env, windowsHide: true, encoding: "utf8" });
    if (migration.status !== 0) throw new Error(migration.stderr || "Database migration failed.");
    const child = launch("backend", python, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"], backend, env);
    pids.backend = child.pid;
    await wait(8000, "/api/health", '"service":"TRADEX API"', child);
  }
  if (!(await ready(5173, "/", "TRADEX"))) {
    if (await listening(5173)) throw new Error("Port 5173 belongs to another service.");
    const vite = path.join(frontend, "node_modules", "vite", "bin", "vite.js");
    if (!fs.existsSync(vite)) throw new Error("Run npm ci in frontend first.");
    const child = launch("frontend", process.execPath, [vite, "--host", "127.0.0.1"], frontend);
    pids.frontend = child.pid;
    await wait(5173, "/", "TRADEX", child);
  }
  if (Object.keys(pids).length) {
    const file = path.join(runtime, "pids.json");
    let old = {};
    try { old = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
    fs.writeFileSync(file, JSON.stringify({ ...old, ...pids }, null, 2));
  }
  console.log("TRADEX ready at http://127.0.0.1:5173/");
}
main().catch((err) => { console.error(err.message); process.exitCode = 1; });

