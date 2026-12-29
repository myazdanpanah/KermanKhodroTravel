"""Local Runtime Manager: containers, servers, fixture and health checks."""

from __future__ import annotations

import json
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ..config import Config


def port_open(port: int, host: str = "127.0.0.1") -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(1.0)
        return sock.connect_ex((host, port)) == 0


def http_ok(url: str, timeout: float = 3.0) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            return 200 <= resp.status < 500
    except urllib.error.HTTPError as exc:
        return 200 <= exc.code < 500
    except Exception:
        return False


def _python(cfg: Config) -> Path:
    return cfg.repo_root / cfg.project["project"]["python_executable"]


def _run(args: list[str], cwd: Path, timeout: int = 120, env: dict[str, str] | None = None) -> subprocess.CompletedProcess:
    full_env = os.environ.copy()
    if env:
        full_env.update(env)
    return subprocess.run(
        args, cwd=str(cwd), capture_output=True, text=True, encoding="utf-8", errors="replace",
        timeout=timeout, env=full_env,
    )


@dataclass
class RuntimeHandle:
    cfg: Config
    started: list[subprocess.Popen] = field(default_factory=list)
    started_containers: list[str] = field(default_factory=list)
    log_files: list[Path] = field(default_factory=list)

    @property
    def frontend_url(self) -> str:
        return self.cfg.runtime["frontend"]["url"]

    @property
    def backend_url(self) -> str:
        return f"http://127.0.0.1:{self.cfg.runtime['backend']['port']}"

    def stop(self) -> None:
        for proc in reversed(self.started):
            try:
                if os.name == "nt":
                    # Kill the whole tree: shell=True (npm) leaves node/Vite children alive otherwise.
                    subprocess.run(
                        ["taskkill", "/T", "/F", "/PID", str(proc.pid)],
                        capture_output=True, timeout=30,
                    )
                else:
                    proc.terminate()
                proc.wait(timeout=10)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        self.started.clear()
        # Containers are left running only if they were already running before us.
        for name in self.started_containers:
            try:
                _run(["docker", "stop", name], self.cfg.repo_root, timeout=30)
            except Exception:
                pass
        self.started_containers.clear()


def _container_running(name: str) -> bool:
    try:
        res = subprocess.run(
            ["docker", "ps", "--filter", f"name={name}", "--filter", "status=running", "--format", "{{.Names}}"],
            capture_output=True, text=True, timeout=15,
        )
        return name in res.stdout
    except Exception:
        return False


def ensure_containers(handle: RuntimeHandle, log) -> None:
    db = handle.cfg.runtime["db"]
    for key in ("docker_container", "redis_container"):
        name = db.get(key)
        if not name:
            continue
        if _container_running(name):
            log(f"container already running: {name}")
            continue
        try:
            res = _run(["docker", "start", name], handle.cfg.repo_root, timeout=60)
            if res.returncode == 0:
                handle.started_containers.append(name)
                log(f"started container: {name}")
            else:
                log(f"could not start container {name}: {res.stderr.strip()[:200]}")
        except Exception as exc:
            log(f"docker error for {name}: {exc}")
    # Wait for Postgres.
    for _ in range(30):
        if port_open(5544):
            break
        time.sleep(1)


def seed_fixture(cfg: Config) -> dict[str, Any]:
    script = cfg.home / "src" / "kkt_autoguide" / "runtime" / "seed_fixture.py"
    res = _run(
        [str(_python(cfg)), str(script)], cfg.repo_root, timeout=120,
        env={"PYTHONIOENCODING": "utf-8"},
    )
    if res.returncode != 0:
        raise RuntimeError(f"fixture seeding failed: {res.stderr.strip()[-600:] or res.stdout.strip()[-600:]}")
    line = res.stdout.strip().splitlines()[-1]
    return json.loads(line)


def start_runtime(cfg: Config, log=None) -> RuntimeHandle:
    log = log or (lambda msg: None)
    handle = RuntimeHandle(cfg=cfg)
    runtime_logs = cfg.workspace / "runtime"
    runtime_logs.mkdir(parents=True, exist_ok=True)

    ensure_containers(handle, log)

    rt = cfg.runtime
    backend_port = rt["backend"]["port"]
    frontend_port = rt["frontend"]["port"]

    # Backend
    if port_open(backend_port) and http_ok(rt["backend"]["health_url"]):
        log(f"backend already healthy on {backend_port}; reusing")
    else:
        log_file = runtime_logs / "backend.log"
        fh = log_file.open("w", encoding="utf-8")
        handle.log_files.append(log_file)
        env = os.environ.copy()
        proc = subprocess.Popen(
            [str(_python(cfg)), "manage.py", "runserver", f"127.0.0.1:{backend_port}", "--noreload"],
            cwd=str(cfg.repo_root / rt["backend"]["cwd"]),
            stdout=fh, stderr=subprocess.STDOUT, env=env,
        )
        handle.started.append(proc)
        log(f"backend starting on {backend_port} (log: {log_file})")

    # Frontend
    if port_open(frontend_port) and http_ok(rt["frontend"]["url"]):
        log(f"frontend already healthy on {frontend_port}; reusing")
    else:
        log_file = runtime_logs / "frontend.log"
        fh = log_file.open("w", encoding="utf-8")
        handle.log_files.append(log_file)
        env = os.environ.copy()
        env.update(rt["frontend"].get("env", {}))
        proc = subprocess.Popen(
            rt["frontend"]["start_command"], cwd=str(cfg.repo_root / rt["frontend"]["cwd"]),
            stdout=fh, stderr=subprocess.STDOUT, env=env, shell=True,
        )
        handle.started.append(proc)
        log(f"frontend starting on {frontend_port} (log: {log_file})")

    timeout = rt.get("startup_timeout_seconds", 120)
    deadline = time.time() + timeout
    backend_ready = frontend_ready = False
    while time.time() < deadline:
        if not backend_ready:
            backend_ready = http_ok(rt["backend"]["health_url"])
        if not frontend_ready:
            frontend_ready = http_ok(rt["frontend"]["url"])
        if backend_ready and frontend_ready:
            break
        time.sleep(1.5)
    if not backend_ready:
        handle.stop()
        raise RuntimeError(f"backend did not become healthy at {rt['backend']['health_url']}")
    if not frontend_ready:
        handle.stop()
        raise RuntimeError(f"frontend did not become healthy at {rt['frontend']['url']}")
    log("backend and frontend are healthy")
    return handle


def doctor(cfg: Config) -> dict[str, Any]:
    checks: list[dict[str, Any]] = []

    def add(name: str, ok: bool, detail: str) -> None:
        checks.append({"check": name, "ok": bool(ok), "detail": detail})

    add("python", sys.version_info >= (3, 11), sys.version.split()[0])
    for mod in ("playwright", "pydantic", "yaml", "PIL", "jinja2", "piper"):
        try:
            __import__(mod)
            add(f"dependency:{mod}", True, "installed")
        except Exception as exc:  # pragma: no cover - depends on env
            add(f"dependency:{mod}", False, str(exc))
    try:
        import mkdocs  # noqa: F401
        add("dependency:mkdocs", True, "installed")
    except Exception as exc:
        add("dependency:mkdocs", False, str(exc))

    ffmpeg = shutil.which(cfg.voice["video"]["ffmpeg"]) or shutil.which("ffmpeg")
    add("ffmpeg", bool(ffmpeg), ffmpeg or "not found on PATH")
    font = cfg.path(cfg.branding["font_regular"])
    add("font:Vazirmatn", font.is_file(), str(font))
    model = cfg.path(cfg.voice["tts"]["model_path"])
    add("tts:piper_model", model.is_file(), str(model))
    add("secret:fixture_password", bool(os.environ.get(cfg.fixture["password_env"])),
        f"{cfg.fixture['password_env']} {'set' if os.environ.get(cfg.fixture['password_env']) else 'missing (copy .env.example to .env)'}")

    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            kwargs = {}
            channel = cfg.capture["browser"].get("channel")
            if channel:
                kwargs["channel"] = channel
            browser = p.chromium.launch(headless=True, **kwargs)
            add("browser", True, f"{browser.version} (channel={channel or 'chromium'})")
            browser.close()
    except Exception as exc:
        add("browser", False, str(exc)[:300])

    add("docker", shutil.which("docker") is not None, shutil.which("docker") or "not found")
    add("db:port", port_open(5544), "127.0.0.1:5544")
    add("redis:port", port_open(6379), "127.0.0.1:6379")
    add("port:backend(8010)", not port_open(8010) or http_ok(cfg.runtime["backend"]["health_url"]),
        "free or healthy")
    add("port:frontend(3100)", not port_open(3100) or http_ok(cfg.runtime["frontend"]["url"]),
        "free or healthy")
    return {"generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "ok": all(c["ok"] for c in checks), "checks": checks}
