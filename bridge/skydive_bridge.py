#!/usr/bin/env python3
"""OpenSkydive desktop bridge.

A small localhost-only HTTP service that lets the OpenSkydive web UI see the
primary screen and send mouse/keyboard actions to the real computer.

Endpoints
---------
GET  /health  -> dependency + display status
GET  /screen  -> current screen as a JPEG data URL
POST /action  -> perform one normalized action (click, type, key, ...)

Every endpoint requires the per-launch token in the ``X-Bridge-Token`` header.
The bridge generates a new random token at each start (or uses ``--token`` /
``BRIDGE_TOKEN``), writes it to a private file (mode 0600) for the OpenSkydive
API server, and removes the file when it stops.

Only the standard library is imported at module load so that ``--self-test``
still works when optional dependencies are missing.

Security notes
--------------
* Binds to 127.0.0.1 only. Use the API server proxy; do not expose this port
  to a network.
* Requests without a valid token get 401 and never reach screen capture or
  input. Cross-origin browser requests are not allowed.
* Request bodies are never logged. Response bodies are never logged.
* Starts unlimited. Stop it with Ctrl+C when you are done.
"""

from __future__ import annotations

import argparse
import base64
import hmac
import http.client
import io
import json
import math
import os
import secrets
import signal
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

VERSION = "1.0.0"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765
DEFAULT_TOKEN_FILE = os.path.join(".openskydive", "bridge-token")

MAX_BODY_BYTES = 256_000
MAX_TEXT_CHARS = 10_000
MAX_WAIT_MS = 5_000
MAX_SCROLL_UNITS = 30
MAX_COMBO_KEYS = 6
JPEG_QUALITY = 68

# Cursor travel time in seconds for each action speed.
SPEED_DURATIONS = {
    "deliberate": 0.55,
    "balanced": 0.28,
    "fast": 0.10,
}

# Logical names accepted in key combos, mapped to pyautogui names.
KEY_ALIASES = {
    "ENTER": "enter",
    "RETURN": "enter",
    "ESC": "esc",
    "ESCAPE": "esc",
    "TAB": "tab",
    "BACKSPACE": "backspace",
    "DELETE": "delete",
    "DEL": "delete",
    "SPACE": "space",
    "UP": "up",
    "DOWN": "down",
    "LEFT": "left",
    "RIGHT": "right",
    "HOME": "home",
    "END": "end",
    "PAGEUP": "pageup",
    "PAGEDOWN": "pagedown",
    "INSERT": "insert",
    "PRINTSCREEN": "printscreen",
}
for _n in range(1, 13):
    KEY_ALIASES["F%d" % _n] = "f%d" % _n

MODIFIER_ALIASES = {
    "CMD": "cmd",
    "COMMAND": "cmd",
    "META": "cmd",
    "SUPER": "cmd",
    "WIN": "cmd",
    "CTRL": "ctrl",
    "CONTROL": "ctrl",
    "ALT": "alt",
    "OPTION": "alt",
    "SHIFT": "shift",
}

_ACTION_TYPES = ("click", "move", "type", "key", "scroll", "drag", "wait")
_runtime_lock = threading.Lock()
_import_lock = threading.Lock()
_runtime_cache: Optional[Dict[str, Any]] = None


# ---------------------------------------------------------------------------
# Pure helpers (no third-party imports, exercised by --self-test)
# ---------------------------------------------------------------------------


class ActionError(ValueError):
    """Raised when an incoming action is malformed."""


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def is_number(value: Any) -> bool:
    """True for ints/floats that are finite. Booleans are rejected."""
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(float(value))
    )


def to_pixels(value: Any, size: int) -> int:
    """Map a normalized 0..1000 coordinate onto a pixel dimension."""
    return int(round(clamp(float(value), 0.0, 1000.0) / 1000.0 * size))


def normalize_speed(value: Any) -> Tuple[str, float]:
    if isinstance(value, str) and value.lower() in SPEED_DURATIONS:
        name = value.lower()
        return name, SPEED_DURATIONS[name]
    return "balanced", SPEED_DURATIONS["balanced"]


def parse_key_combo(combo: Any, platform_name: Optional[str] = None) -> List[str]:
    """Turn "CMD+SHIFT+S" into pyautogui key names.

    Raises ActionError for empty, oversized, or unknown combos.
    """
    if not isinstance(combo, str):
        raise ActionError("key.combo must be a string")
    compact = combo.replace(" ", "")
    if not compact or compact.startswith("+") or compact.endswith("+") or "++" in compact:
        raise ActionError("key.combo is malformed")
    parts = [p.upper() for p in compact.split("+")]
    if not parts:
        raise ActionError("key.combo is empty")
    if len(parts) > MAX_COMBO_KEYS:
        raise ActionError("key.combo has too many keys")
    plat = platform_name or sys.platform
    keys: List[str] = []
    for part in parts:
        if part in MODIFIER_ALIASES:
            mod = MODIFIER_ALIASES[part]
            if mod == "cmd":
                keys.append("command" if plat == "darwin" else "ctrl")
            else:
                keys.append(mod)
        elif part in KEY_ALIASES:
            keys.append(KEY_ALIASES[part])
        elif len(part) == 1 and part.isalnum():
            keys.append(part.lower())
        else:
            raise ActionError("unknown key in combo: %s" % part[:20])
    return keys


def _require_point(action: Dict[str, Any], x_key: str = "x", y_key: str = "y") -> Tuple[float, float]:
    if not is_number(action.get(x_key)) or not is_number(action.get(y_key)):
        raise ActionError("%s and %s must be numbers" % (x_key, y_key))
    return (
        clamp(float(action[x_key]), 0.0, 1000.0),
        clamp(float(action[y_key]), 0.0, 1000.0),
    )


def validate_action(action: Any) -> Dict[str, Any]:
    """Validate and normalize an action. Returns a fresh dict.

    Raises ActionError on bad input. Unknown extra fields are dropped.
    """
    if not isinstance(action, dict):
        raise ActionError("action must be a JSON object")
    kind = action.get("type")
    if kind not in _ACTION_TYPES:
        raise ActionError("unknown action type: %r" % (kind,))

    if kind == "click":
        x, y = _require_point(action)
        button = action.get("button", "left")
        if button not in ("left", "right"):
            raise ActionError("click.button must be left or right")
        clicks = action.get("clicks", 1)
        if isinstance(clicks, bool) or clicks not in (1, 2):
            raise ActionError("click.clicks must be 1 or 2")
        if button == "right":
            clicks = 1
        clicks = int(clicks)
        speed, duration = normalize_speed(action.get("speed"))
        return {"type": "click", "x": x, "y": y, "button": button, "clicks": clicks, "speed": speed, "duration": duration}

    if kind == "move":
        x, y = _require_point(action)
        speed, duration = normalize_speed(action.get("speed"))
        return {"type": "move", "x": x, "y": y, "speed": speed, "duration": duration}

    if kind == "type":
        text = action.get("text")
        if not isinstance(text, str):
            raise ActionError("type.text must be a string")
        if not text:
            raise ActionError("type.text is empty")
        return {"type": "type", "text": text[:MAX_TEXT_CHARS]}

    if kind == "key":
        return {"type": "key", "keys": parse_key_combo(action.get("combo"))}

    if kind == "scroll":
        has_x = "x" in action and action.get("x") is not None
        has_y = "y" in action and action.get("y") is not None
        if has_x != has_y:
            raise ActionError("scroll needs both x and y, or neither")
        point: Optional[Tuple[float, float]] = None
        if has_x and has_y:
            point = _require_point(action)
        dy = action.get("deltaY", 0)
        dx = action.get("deltaX", 0)
        if not is_number(dy) or not is_number(dx):
            raise ActionError("scroll.deltaX and scroll.deltaY must be numbers")
        return {
            "type": "scroll",
            "point": point,
            "deltaX": clamp(float(dx), -100_000.0, 100_000.0),
            "deltaY": clamp(float(dy), -100_000.0, 100_000.0),
        }

    if kind == "drag":
        fx, fy = _require_point(action, "fromX", "fromY")
        tx, ty = _require_point(action, "toX", "toY")
        speed, duration = normalize_speed(action.get("speed"))
        return {
            "type": "drag",
            "fromX": fx,
            "fromY": fy,
            "toX": tx,
            "toY": ty,
            "speed": speed,
            "duration": duration,
        }

    # wait
    ms = action.get("ms", 0)
    if not is_number(ms):
        raise ActionError("wait.ms must be a number")
    return {"type": "wait", "ms": int(clamp(float(ms), 0.0, float(MAX_WAIT_MS)))}


def scroll_units(delta: float) -> int:
    """Convert pixel-ish scroll deltas into wheel clicks (positive = down)."""
    if delta == 0:
        return 0
    units = int(abs(float(delta)) / 100.0 + 0.5)  # round half up
    units = max(1, min(MAX_SCROLL_UNITS, units))
    return units if delta > 0 else -units


# ---------------------------------------------------------------------------
# Optional third-party dependencies
# ---------------------------------------------------------------------------


def load_runtime() -> Tuple[Optional[Dict[str, Any]], str]:
    """Import optional dependencies lazily. Returns (modules, error message)."""
    global _runtime_cache
    with _import_lock:
        if _runtime_cache is not None:
            return _runtime_cache, ""

    modules: Dict[str, Any] = {}
    problems: List[str] = []

    try:
        import mss  # type: ignore

        modules["mss"] = mss
    except Exception as exc:  # pragma: no cover - depends on host
        problems.append("mss (%s)" % type(exc).__name__)

    try:
        from PIL import Image  # type: ignore

        modules["Image"] = Image
    except Exception as exc:  # pragma: no cover - depends on host
        problems.append("Pillow (%s)" % type(exc).__name__)

    try:
        import pyautogui  # type: ignore

        pyautogui.FAILSAFE = True
        pyautogui.PAUSE = 0.02
        modules["pyautogui"] = pyautogui
        modules["platform_name"] = sys.platform
    except Exception as exc:  # pragma: no cover - depends on host
        # On Linux pyautogui can raise KeyError("DISPLAY") during import.
        problems.append("pyautogui (%s)" % type(exc).__name__)

    try:
        import pyperclip  # type: ignore

        modules["pyperclip"] = pyperclip
    except Exception as exc:  # pragma: no cover - depends on host
        problems.append("pyperclip (%s)" % type(exc).__name__)

    if problems and not modules:
        # Nothing usable at all.
        modules = {}

    if problems:
        message = (
            "pip install -r bridge/requirements.txt. Could not import: "
            + ", ".join(problems)
        )
        if "pyautogui" in " ".join(problems) and sys.platform.startswith("linux"):
            message += (
                ". On Linux, pyautogui also needs an X display and the "
                "python3-tk / python3-xlib / scrot packages."
            )
        if modules:
            # Partially usable. Report the error but keep what did import so
            # /health can give a clearer message.
            return None, message
        return None, message

    with _import_lock:
        _runtime_cache = modules
    return modules, ""


def _screen_size(mods: Dict[str, Any]) -> Tuple[int, int, int]:
    """Return (width, height, display_count) for the primary screen."""
    mss_mod = mods["mss"]
    with mss_mod.mss() as sct:
        monitors = sct.monitors
        if len(monitors) < 2:
            raise RuntimeError("no monitor detected")
        primary = monitors[1]
        return int(primary["width"]), int(primary["height"]), len(monitors) - 1


def health_payload() -> Dict[str, Any]:
    mods, problem = load_runtime()
    if problem or mods is None:
        return {
            "ok": False,
            "error": "missing_dependencies",
            "version": VERSION,
            "message": problem or "optional dependencies are unavailable",
        }
    try:
        with _runtime_lock:
            width, height, count = _screen_size(mods)
    except Exception as exc:  # pragma: no cover - depends on host
        return {
            "ok": False,
            "error": "no_display",
            "version": VERSION,
            "message": "Could not read the primary screen: %s" % type(exc).__name__,
        }
    return {
        "ok": True,
        "version": VERSION,
        "platform": sys.platform,
        "screen": {"width": width, "height": height},
        "display_count": count,
    }


def capture_screen(mods: Dict[str, Any]) -> Dict[str, Any]:
    mss_mod = mods["mss"]
    image_mod = mods["Image"]
    with mss_mod.mss() as sct:
        monitor = sct.monitors[1]
        shot = sct.grab(monitor)
        width, height = int(shot.width), int(shot.height)
        image = image_mod.frombytes("RGB", shot.size, shot.rgb)
        buffer = io.BytesIO()
        image.save(buffer, format="JPEG", quality=JPEG_QUALITY, optimize=True)
        encoded = base64.b64encode(buffer.getvalue()).decode("ascii")

    cursor_x = cursor_y = 0
    try:
        position = mods["pyautogui"].position()
        cursor_x, cursor_y = int(position[0]), int(position[1])
    except Exception:
        pass

    return {
        "image": "data:image/jpeg;base64," + encoded,
        "width": width,
        "height": height,
        "cursorX": cursor_x,
        "cursorY": cursor_y,
    }


def _type_text(mods: Dict[str, Any], text: str) -> None:
    pyautogui = mods["pyautogui"]
    pyperclip = mods.get("pyperclip")
    if pyperclip is None:
        _type_raw(pyautogui, text)
        return

    previous: Optional[str] = None
    try:
        previous = pyperclip.paste()
    except Exception:
        previous = None

    pasted = False
    try:
        pyperclip.copy(text)
        time.sleep(0.06)
        paste_key = "command" if sys.platform == "darwin" else "ctrl"
        pyautogui.hotkey(paste_key, "v")
        time.sleep(0.12)
        pasted = True
    except Exception:
        pasted = False
    finally:
        if pasted and previous is not None:
            try:
                pyperclip.copy(previous)
            except Exception:
                pass

    if not pasted:
        _type_raw(pyautogui, text)


def _type_raw(pyautogui: Any, text: str) -> None:
    """Fallback for systems where clipboard paste is unavailable."""
    for index, line in enumerate(text.split("\n")):
        if index:
            pyautogui.press("enter")
        if line:
            pyautogui.write(line, interval=0.02)


def execute_action(mods: Dict[str, Any], action: Dict[str, Any]) -> None:
    """Execute a validated action. Caller must hold _runtime_lock."""
    pyautogui = mods["pyautogui"]
    kind = action["type"]

    if kind == "wait":
        time.sleep(action["ms"] / 1000.0)
        return

    width, height, _count = _screen_size(mods)

    if kind == "move":
        pyautogui.moveTo(
            to_pixels(action["x"], width),
            to_pixels(action["y"], height),
            duration=action["duration"],
        )
        return

    if kind == "click":
        px = to_pixels(action["x"], width)
        py = to_pixels(action["y"], height)
        pyautogui.moveTo(px, py, duration=action["duration"])
        pyautogui.click(
            x=px,
            y=py,
            clicks=action["clicks"],
            interval=0.08 if action["clicks"] == 2 else 0.0,
            button=action["button"],
        )
        return

    if kind == "drag":
        fx = to_pixels(action["fromX"], width)
        fy = to_pixels(action["fromY"], height)
        tx = to_pixels(action["toX"], width)
        ty = to_pixels(action["toY"], height)
        pyautogui.moveTo(fx, fy, duration=action["duration"])
        pyautogui.mouseDown()
        try:
            pyautogui.moveTo(tx, ty, duration=max(0.15, action["duration"] * 1.6))
        finally:
            pyautogui.mouseUp()
        return

    if kind == "scroll":
        amount_y = scroll_units(action["deltaY"])
        amount_x = scroll_units(action["deltaX"])
        if action["point"] is not None:
            px = to_pixels(action["point"][0], width)
            py = to_pixels(action["point"][1], height)
            pyautogui.moveTo(px, py, duration=0.0)
        if amount_y:
            pyautogui.scroll(-amount_y)  # positive deltaY means "scroll down"
        if amount_x:
            try:
                pyautogui.hscroll(amount_x)
            except Exception:
                pass
        return

    if kind == "type":
        _type_text(mods, action["text"])
        return

    if kind == "key":
        keys = action["keys"]
        if len(keys) > 1:
            pyautogui.hotkey(*keys)
        else:
            pyautogui.press(keys[0])
        return

    raise ActionError("unhandled action type: %s" % kind)


def error_payload(code: str, message: str) -> Dict[str, Any]:
    return {"ok": False, "error": code, "message": message}


# ---------------------------------------------------------------------------
# Per-launch token (shared with the API server through env or a 0600 file)
# ---------------------------------------------------------------------------


def default_token_file() -> str:
    """Path of the token file. ``BRIDGE_TOKEN_FILE`` overrides the default."""
    configured = os.environ.get("BRIDGE_TOKEN_FILE", "").strip()
    if configured:
        return os.path.abspath(os.path.expanduser(configured))
    return os.path.join(os.path.expanduser("~"), DEFAULT_TOKEN_FILE)


def resolve_bridge_token(explicit: Optional[str] = None) -> str:
    """Return the per-launch token from an argument/env, or make a new one."""
    value = (explicit or os.environ.get("BRIDGE_TOKEN", "")).strip()
    if value:
        if len(value) < 16:
            raise ActionError("BRIDGE_TOKEN must be at least 16 characters")
        return value
    return secrets.token_urlsafe(32)


def write_token_file(path: str, token: str) -> None:
    """Write the token so only the current user can read it (mode 0600)."""
    directory = os.path.dirname(path) or "."
    os.makedirs(directory, mode=0o700, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        os.write(fd, token.encode("utf-8"))
    finally:
        os.close(fd)
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass


def remove_token_file(path: str, token: str) -> bool:
    """Remove the token file only if it still holds this launch's token."""
    try:
        with open(path, "r", encoding="utf-8") as handle:
            current = handle.read().strip()
    except OSError:
        return False
    if current != token:
        return False
    try:
        os.unlink(path)
        return True
    except OSError:
        return False


def token_matches(provided: Any, expected: Any) -> bool:
    """Constant-time token comparison. Empty or missing tokens never match."""
    if not isinstance(provided, str) or not isinstance(expected, str):
        return False
    if not provided or not expected:
        return False
    return hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8"))

# ---------------------------------------------------------------------------
# HTTP layer
# ---------------------------------------------------------------------------


class BridgeHandler(BaseHTTPRequestHandler):
    server_version = "OpenSkydiveBridge/" + VERSION
    protocol_version = "HTTP/1.1"

    # -- logging: method + path + status only, never bodies -----------------

    def log_request(self, code: Any = "-", size: Any = "-") -> None:
        path = urlparse(getattr(self, "path", "")).path
        try:
            status = int(code)
        except Exception:
            status = 0
        sys.stderr.write("[bridge] %s %s %s\n" % (getattr(self, "command", "-"), path, status))
        sys.stderr.flush()

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Silence the default logger; it can include error details.
        return

    # -- responses ---------------------------------------------------------

    def _send_json(self, status: int, payload: Dict[str, Any], extra_headers: Optional[Dict[str, str]] = None) -> None:
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            if extra_headers:
                for key, value in extra_headers.items():
                    self.send_header(key, value)
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _deps_ready_or_503(self) -> Optional[Dict[str, Any]]:
        mods, problem = load_runtime()
        if problem or mods is None:
            self._send_json(503, error_payload("missing_dependencies", problem or "optional dependencies are unavailable"))
            return None
        return mods

    # -- authentication ----------------------------------------------------

    def _authorized(self) -> bool:
        """Check X-Bridge-Token. Send 401 and return False when it is wrong."""
        if token_matches(self.headers.get("X-Bridge-Token", ""), getattr(self.server, "token", "")):
            return True
        # Close the connection so an unread request body cannot be parsed as a
        # new request on a keep-alive connection.
        self.close_connection = True
        self._send_json(
            401,
            error_payload(
                "unauthorized",
                "Missing or invalid X-Bridge-Token header. Start the API server so it can read the bridge token file, or set BRIDGE_TOKEN for both.",
            ),
            extra_headers={"Connection": "close"},
        )
        return False

    # -- verbs -------------------------------------------------------------

    def do_OPTIONS(self) -> None:  # noqa: N802
        # The API server calls the bridge from Node, so browsers never need CORS.
        self._send_json(
            405,
            error_payload("method_not_allowed", "Cross-origin requests are not supported. Use the OpenSkydive server proxy."),
        )

    def do_GET(self) -> None:  # noqa: N802
        path = urlparse(self.path).path.rstrip("/") or "/"

        if not self._authorized():
            return

        if path == "/health":
            self._send_json(200, health_payload())
            return

        if path == "/screen":
            mods = self._deps_ready_or_503()
            if mods is None:
                return
            try:
                with _runtime_lock:
                    payload = capture_screen(mods)
            except Exception as exc:  # pragma: no cover - depends on host
                self._send_json(500, error_payload("screen_capture_failed", "%s: %s" % (type(exc).__name__, str(exc)[:160])))
                return
            self._send_json(200, payload)
            return

        self._send_json(404, error_payload("not_found", "unknown endpoint; try GET /health, GET /screen, or POST /action"))

    def do_POST(self) -> None:  # noqa: N802
        path = urlparse(self.path).path.rstrip("/") or "/"

        if not self._authorized():
            return

        if path != "/action":
            self._send_json(404, error_payload("not_found", "unknown endpoint; use POST /action"))
            return

        mods = self._deps_ready_or_503()
        if mods is None:
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = -1
        if length <= 0:
            self._send_json(400, error_payload("bad_request", "missing JSON body"))
            return
        if length > MAX_BODY_BYTES:
            self._send_json(413, error_payload("payload_too_large", "body exceeds %d bytes" % MAX_BODY_BYTES))
            return

        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception:
            self._send_json(400, error_payload("bad_json", "body must be valid JSON"))
            return

        try:
            action = validate_action(data)
        except ActionError as exc:
            self._send_json(400, error_payload("invalid_action", str(exc)))
            return

        started = time.time()
        try:
            with _runtime_lock:
                execute_action(mods, action)
        except ActionError as exc:
            self._send_json(400, error_payload("invalid_action", str(exc)))
            return
        except Exception as exc:  # pragma: no cover - depends on host
            sys.stderr.write("[bridge] action failed: %s\n" % type(exc).__name__)
            self._send_json(500, error_payload("action_failed", "%s: %s" % (type(exc).__name__, str(exc)[:160])))
            return

        self._send_json(200, {"ok": True, "action": action["type"], "elapsedMs": int((time.time() - started) * 1000)})


class BridgeServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


# ---------------------------------------------------------------------------
# Self-test and entry point
# ---------------------------------------------------------------------------


def _expect_action_error(action: Any) -> bool:
    try:
        validate_action(action)
        return False
    except ActionError:
        return True


def _http_request(port: int, method: str, path: str, headers: Dict[str, str], body: Optional[str] = None) -> Tuple[int, str]:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        return response.status, response.read().decode("utf-8", "replace")
    finally:
        connection.close()


def self_test() -> int:
    failures: List[str] = []

    def check(name: str, condition: bool) -> None:
        if not condition:
            failures.append(name)

    # Coordinate scaling and clamping.
    check("to_pixels mid", to_pixels(500, 1440) == 720)
    check("to_pixels low clamp", to_pixels(-10, 1000) == 0)
    check("to_pixels high clamp", to_pixels(2000, 1000) == 1000)
    check("to_pixels fractional", to_pixels(250, 1440) == 360)

    # Key parsing across platforms.
    check("cmd on mac", parse_key_combo("CMD+S", "darwin") == ["command", "s"])
    check("cmd on linux", parse_key_combo("CMD+S", "linux") == ["ctrl", "s"])
    check("ctrl shift", parse_key_combo("CTRL+SHIFT+T", "win32") == ["ctrl", "shift", "t"])
    check("named keys", parse_key_combo("ENTER", "linux") == ["enter"])
    check("escape alias", parse_key_combo("Esc", "linux") == ["esc"])
    check("function key", parse_key_combo("F5", "linux") == ["f5"])
    check("space key", parse_key_combo("CTRL+SPACE", "linux") == ["ctrl", "space"])
    for bad in ("", "NOPE", "CTRL+", "CTRL+SHIFT+ALT+META+ALT+F1+ENTER+NOPE", 123):
        failed = False
        try:
            parse_key_combo(bad, "linux")  # type: ignore[arg-type]
        except ActionError:
            failed = True
        check("reject key combo %r" % (bad,), failed)

    # Action validation.
    click = validate_action({"type": "click", "x": 1500, "y": -3, "clicks": 2, "button": "left"})
    check("click clamps coords", click["x"] == 1000.0 and click["y"] == 0.0)
    check("click keeps fields", click["clicks"] == 2 and click["button"] == "left")
    check("click duration default", click["duration"] == SPEED_DURATIONS["balanced"])
    fast = validate_action({"type": "move", "x": 1, "y": 2, "speed": "fast"})
    check("fast speed duration", fast["duration"] == SPEED_DURATIONS["fast"])
    right = validate_action({"type": "click", "x": 10, "y": 10, "button": "right", "clicks": 2})
    check("right click single", right["clicks"] == 1)
    typed = validate_action({"type": "type", "text": "x" * (MAX_TEXT_CHARS + 50)})
    check("text is capped", len(typed["text"]) == MAX_TEXT_CHARS)
    waited = validate_action({"type": "wait", "ms": 99_999})
    check("wait is capped", waited["ms"] == MAX_WAIT_MS)
    scrolled = validate_action({"type": "scroll", "deltaY": 320})
    check("scroll point optional", scrolled["point"] is None)
    scrolled_xy = validate_action({"type": "scroll", "x": 100, "y": 200, "deltaY": -200, "deltaX": 50})
    check("scroll point pair", scrolled_xy["point"] == (100.0, 200.0))
    dragged = validate_action({"type": "drag", "fromX": 1, "fromY": 2, "toX": 300, "toY": 400, "speed": "deliberate"})
    check("drag duration", dragged["duration"] == SPEED_DURATIONS["deliberate"])

    check("scroll down positive", scroll_units(500) == 5)
    check("scroll up negative", scroll_units(-250) == -3)
    check("scroll tiny nonzero", scroll_units(1) == 1)
    check("scroll capped", scroll_units(100_000) == MAX_SCROLL_UNITS)

    for bad_action in (
        None,
        [],
        {"type": "teleport"},
        {"type": "click", "x": "1", "y": 2},
        {"type": "click", "x": True, "y": 2},
        {"type": "click", "x": 1, "y": 2, "button": "middle"},
        {"type": "click", "x": 1, "y": 2, "clicks": 3},
        {"type": "type", "text": ""},
        {"type": "type"},
        {"type": "key", "combo": "UNKNOWNKEY"},
        {"type": "scroll", "x": 1, "deltaY": 100},
        {"type": "scroll", "deltaY": "down"},
        {"type": "drag", "fromX": 1, "fromY": 2, "toX": 3},
        {"type": "wait", "ms": "soon"},
    ):
        check("reject action %r" % (bad_action,), _expect_action_error(bad_action))

    # Per-launch token helpers and HTTP auth.
    generated = resolve_bridge_token()
    check("generated token length", len(generated) >= 32)
    check("generated token rotates", resolve_bridge_token() != generated)
    check("explicit token kept", resolve_bridge_token("x" * 24) == "x" * 24)
    short_rejected = False
    try:
        resolve_bridge_token("too-short")
    except ActionError:
        short_rejected = True
    check("short explicit token rejected", short_rejected)
    check("token matches", token_matches("abc123", "abc123"))
    check("token mismatch", not token_matches("abc123", "abc124"))
    check("empty token rejected", not token_matches("", ""))
    check("missing token rejected", not token_matches(None, "abc123"))

    with tempfile.TemporaryDirectory() as tmp:
        token_path = os.path.join(tmp, "private", "bridge-token")
        sample = "t" * 32
        write_token_file(token_path, sample)
        check("token file mode 0600", (os.stat(token_path).st_mode & 0o777) == 0o600)
        with open(token_path, "r", encoding="utf-8") as handle:
            check("token file contents", handle.read() == sample)

        token_server = BridgeServer(("127.0.0.1", 0), BridgeHandler)
        token_server.token = sample
        thread = threading.Thread(
            target=token_server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True
        )
        thread.start()
        port = token_server.server_address[1]
        try:
            status, _body = _http_request(port, "GET", "/health", {})
            check("http rejects missing token", status == 401)
            status, _body = _http_request(port, "GET", "/health", {"X-Bridge-Token": "wrong-token"})
            check("http rejects wrong token", status == 401)
            status, _body = _http_request(
                port,
                "POST",
                "/action",
                {"Content-Type": "application/json"},
                json.dumps({"type": "wait", "ms": 0}),
            )
            check("http rejects action without token", status == 401)
            status, _body = _http_request(port, "GET", "/health", {"X-Bridge-Token": sample})
            check("http accepts valid token", status in (200, 503))
            status, _body = _http_request(port, "OPTIONS", "/action", {"Origin": "https://example.test"})
            check("http rejects preflight", status == 405)
        finally:
            token_server.shutdown()
            token_server.server_close()
            thread.join(timeout=2)

        check("token file kept for other token", not remove_token_file(token_path, "other-token"))
        check("token file removed for owner", remove_token_file(token_path, sample) and not os.path.exists(token_path))

    if failures:
        sys.stderr.write("bridge self-test FAILED: %s\n" % ", ".join(failures))
        return 1
    print("bridge self-test: OK")
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="OpenSkydive local desktop bridge")
    parser.add_argument("--self-test", action="store_true", help="run pure helper checks and exit")
    parser.add_argument("--host", default=os.environ.get("BRIDGE_HOST", DEFAULT_HOST))
    parser.add_argument("--port", type=int, default=int(os.environ.get("BRIDGE_PORT", str(DEFAULT_PORT))))
    parser.add_argument("--token", default=None, help="shared token (default: BRIDGE_TOKEN env or a new random token for this launch)")
    parser.add_argument("--token-file", default=default_token_file(), help="file that holds the token for the API server")
    args = parser.parse_args(argv)

    if args.self_test:
        return self_test()

    if args.host not in ("127.0.0.1", "localhost", "::1"):
        sys.stderr.write("Refusing to bind to a non-local address. The bridge needs a token and is for local use only.\n")
        return 2

    try:
        token = resolve_bridge_token(args.token)
    except ActionError as exc:
        sys.stderr.write("%s\n" % exc)
        return 2

    bind_host = "127.0.0.1" if args.host in ("127.0.0.1", "localhost") else "::1"
    try:
        server = BridgeServer((bind_host, args.port), BridgeHandler)
    except OSError as exc:
        sys.stderr.write("Could not start bridge on %s:%d: %s\n" % (bind_host, args.port, exc))
        return 1
    server.token = token

    token_path = os.path.abspath(os.path.expanduser(args.token_file))
    explicit_token = bool((args.token or os.environ.get("BRIDGE_TOKEN", "")).strip())
    token_written = False
    try:
        write_token_file(token_path, token)
        token_written = True
    except OSError as exc:
        if not explicit_token:
            sys.stderr.write("Could not write bridge token file %s: %s\n" % (token_path, exc))
            sys.stderr.write("Set BRIDGE_TOKEN_FILE to a writable path, or set BRIDGE_TOKEN for both the bridge and the server.\n")
            server.server_close()
            return 1
        sys.stderr.write("WARNING: could not write token file %s: %s\n" % (token_path, exc))

    sys.stderr.write("OpenSkydive bridge %s listening on http://%s:%d (token required)\n" % (VERSION, bind_host, args.port))
    if token_written:
        sys.stderr.write("Token file: %s (mode 0600)\n" % token_path)
    mods, problem = load_runtime()
    if problem:
        sys.stderr.write("WARNING: %s\n" % problem)
    elif mods is not None:
        try:
            width, height, count = _screen_size(mods)
            sys.stderr.write("Primary screen: %dx%d (%d display(s))\n" % (width, height, count))
        except Exception as exc:
            sys.stderr.write("WARNING: could not read the primary screen: %s\n" % type(exc).__name__)
    sys.stderr.write("Press Ctrl+C to stop. Local use only.\n")
    sys.stderr.flush()

    def handle_stop(signum: int, frame: Any) -> None:
        raise KeyboardInterrupt

    try:
        signal.signal(signal.SIGTERM, handle_stop)
    except (ValueError, OSError):
        pass

    try:
        server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        if token_written:
            remove_token_file(token_path, token)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
