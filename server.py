"""Local-only Compost prototype server.

The web app and uploads stay on this computer. TripoSR is an optional,
separately installed backend configured through environment variables.
"""

from __future__ import annotations

import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import threading
import uuid
import webbrowser
from email import policy
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parent
WEB_ROOT = ROOT / "web"
DATA_ROOT = Path(os.environ.get("COMPOST_DATA_DIR", ROOT / "data")).resolve()
MAX_PHOTOS = 4
MAX_FILE_BYTES = 15 * 1024 * 1024
MAX_REQUEST_BYTES = MAX_PHOTOS * MAX_FILE_BYTES + 1024 * 1024
ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
GENERATION_LOCK = threading.Lock()


def engine_config() -> tuple[Path | None, str, int]:
    engine_home_text = os.environ.get("COMPOST_TRIPOSR_HOME", "").strip()
    engine_home = Path(engine_home_text).expanduser().resolve() if engine_home_text else None
    engine_python = os.environ.get("COMPOST_TRIPOSR_PYTHON", sys.executable).strip()
    try:
        chunk_size = int(os.environ.get("COMPOST_CHUNK_SIZE", "2048"))
    except ValueError:
        chunk_size = 2048
    chunk_size = max(256, min(chunk_size, 8192))
    return engine_home, engine_python, chunk_size


def engine_ready() -> tuple[bool, str]:
    engine_home, engine_python, _ = engine_config()
    if engine_home is None:
        return False, "Configura COMPOST_TRIPOSR_HOME para habilitar generación local."
    script = engine_home / "run.py"
    if not script.is_file():
        return False, "No se encontró run.py dentro de COMPOST_TRIPOSR_HOME."
    if Path(engine_python).is_file() is False and shutil.which(engine_python) is None:
        return False, "No se encontró el Python configurado para TripoSR."
    return True, "TripoSR está configurado. La primera generación puede descargar sus pesos."


def parse_multipart(content_type: str, body: bytes) -> list[tuple[str, str, bytes]]:
    """Return (field name, submitted filename, payload) for uploaded files."""
    headers = (
        "Content-Type: " + content_type + "\r\n"
        "MIME-Version: 1.0\r\n\r\n"
    ).encode("ascii", errors="strict")
    message = BytesParser(policy=policy.default).parsebytes(headers + body)
    if not message.is_multipart():
        raise ValueError("El formulario no contiene archivos multipart.")

    result: list[tuple[str, str, bytes]] = []
    for part in message.iter_parts():
        if part.get_content_disposition() != "form-data":
            continue
        field_name = part.get_param("name", header="content-disposition")
        filename = part.get_filename()
        if field_name != "photos" or not filename:
            continue
        payload = part.get_payload(decode=True) or b""
        result.append((field_name, filename, payload))
    return result


class CompostHandler(BaseHTTPRequestHandler):
    server_version = "CompostLocal/0.1"

    def log_message(self, fmt: str, *args: object) -> None:
        # Do not log submitted file names or request bodies.
        super().log_message(fmt, *args)

    def send_json(self, status: int, data: dict[str, object]) -> None:
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def send_file(self, path: Path) -> None:
        try:
            data = path.read_bytes()
        except OSError:
            self.send_error(404, "Archivo no encontrado")
            return
        content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        if path.suffix.lower() == ".glb":
            self.send_header("Content-Disposition", 'inline; filename="model.glb"')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        parsed = urlsplit(self.path)
        path = unquote(parsed.path)

        if path == "/api/status":
            ready, message = engine_ready()
            self.send_json(
                200,
                {
                    "app": "Compost",
                    "version": "0.1.0",
                    "local_only": True,
                    "engine": "TripoSR",
                    "engine_ready": ready,
                    "engine_message": message,
                    "max_photos": MAX_PHOTOS,
                    "multiview_fusion": False,
                    "component_segmentation": False,
                    "pose_rigging": False,
                },
            )
            return

        if path == "/":
            self.send_file(WEB_ROOT / "index.html")
            return

        if path.startswith("/web/"):
            relative = path.removeprefix("/web/")
            target = (WEB_ROOT / relative).resolve()
            if WEB_ROOT.resolve() not in target.parents or not target.is_file():
                self.send_error(404, "Archivo no encontrado")
                return
            self.send_file(target)
            return

        output_match = re.fullmatch(r"/api/output/([0-9a-f-]{36})/mesh\.glb", path)
        if output_match:
            target = DATA_ROOT / output_match.group(1) / "output" / "mesh.glb"
            self.send_file(target)
            return

        self.send_error(404, "Ruta no encontrada")

    def do_POST(self) -> None:
        if urlsplit(self.path).path != "/api/generate":
            self.send_error(404, "Ruta no encontrada")
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json(400, {"error": "Tamaño de solicitud inválido."})
            return
        if content_length <= 0 or content_length > MAX_REQUEST_BYTES:
            self.send_json(
                413,
                {"error": "El envío debe tener hasta cuatro fotos de 15 MB cada una."},
            )
            return

        content_type = self.headers.get("Content-Type", "")
        try:
            uploaded = parse_multipart(content_type, self.rfile.read(content_length))
        except (ValueError, UnicodeError):
            self.send_json(400, {"error": "No se pudo leer el formulario de fotos."})
            return

        if not uploaded:
            self.send_json(400, {"error": "Selecciona al menos una imagen."})
            return
        if len(uploaded) > MAX_PHOTOS:
            self.send_json(400, {"error": "La versión actual admite hasta cuatro fotos."})
            return

        project_id = str(uuid.uuid4())
        project_dir = DATA_ROOT / project_id
        input_dir = project_dir / "input"
        input_dir.mkdir(parents=True, exist_ok=True)
        saved_files: list[Path] = []

        for index, (_, submitted_name, payload) in enumerate(uploaded, start=1):
            extension = Path(submitted_name).suffix.lower()
            if extension not in ALLOWED_EXTENSIONS:
                shutil.rmtree(project_dir, ignore_errors=True)
                self.send_json(
                    415,
                    {"error": "Usa imágenes PNG, JPG, JPEG o WEBP."},
                )
                return
            if not payload or len(payload) > MAX_FILE_BYTES:
                shutil.rmtree(project_dir, ignore_errors=True)
                self.send_json(
                    413,
                    {"error": "Cada imagen debe ocupar entre 1 byte y 15 MB."},
                )
                return
            destination = input_dir / ("photo-%02d%s" % (index, extension))
            destination.write_bytes(payload)
            saved_files.append(destination)

        ready, message = engine_ready()
        if not ready:
            self.send_json(
                503,
                {
                    "error": message,
                    "project_id": project_id,
                    "photos_saved": len(saved_files),
                },
            )
            return

        if not GENERATION_LOCK.acquire(blocking=False):
            self.send_json(
                409,
                {
                    "error": "Ya hay una generación en curso. La Víbora procesará una a la vez.",
                    "project_id": project_id,
                    "photos_saved": len(saved_files),
                },
            )
            return

        try:
            engine_home, engine_python, chunk_size = engine_config()
            assert engine_home is not None
            output_dir = project_dir / "output"
            raw_output_dir = output_dir / "triposr"
            output_dir.mkdir(parents=True, exist_ok=True)
            primary_photo = saved_files[0]
            command = [
                engine_python,
                str(engine_home / "run.py"),
                str(primary_photo),
                "--output-dir",
                str(raw_output_dir),
                "--model-save-format",
                "glb",
                "--chunk-size",
                str(chunk_size),
            ]
            completed = subprocess.run(
                command,
                cwd=str(engine_home),
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=60 * 60,
                check=False,
            )
            if completed.returncode != 0:
                log = (completed.stdout + "\n" + completed.stderr).strip()
                self.send_json(
                    500,
                    {
                        "error": "TripoSR terminó con un error. Las fotos siguen guardadas localmente.",
                        "details": log[-5000:],
                        "project_id": project_id,
                        "photos_saved": len(saved_files),
                    },
                )
                return

            generated = raw_output_dir / "0" / "mesh.glb"
            if not generated.is_file():
                self.send_json(
                    500,
                    {
                        "error": "TripoSR terminó, pero no se encontró el archivo GLB esperado.",
                        "project_id": project_id,
                        "photos_saved": len(saved_files),
                    },
                )
                return

            destination = output_dir / "mesh.glb"
            shutil.copy2(generated, destination)
            warnings: list[str] = []
            if len(saved_files) > 1:
                warnings.append(
                    "Esta versión generó el modelo desde la primera foto. Las demás quedaron guardadas como referencias, sin fusionarse."
                )
            self.send_json(
                200,
                {
                    "project_id": project_id,
                    "model_url": "/api/output/%s/mesh.glb" % project_id,
                    "photos_saved": len(saved_files),
                    "warnings": warnings,
                    "message": "Modelo generado localmente con colores por vértice.",
                },
            )
        except subprocess.TimeoutExpired:
            self.send_json(
                504,
                {
                    "error": "La generación superó el límite de una hora.",
                    "project_id": project_id,
                    "photos_saved": len(saved_files),
                },
            )
        except OSError as exc:
            self.send_json(
                500,
                {
                    "error": "No se pudo iniciar el motor local: %s" % exc,
                    "project_id": project_id,
                    "photos_saved": len(saved_files),
                },
            )
        finally:
            GENERATION_LOCK.release()


def main() -> None:
    DATA_ROOT.mkdir(parents=True, exist_ok=True)
    address = ("127.0.0.1", int(os.environ.get("COMPOST_PORT", "8765")))
    server = ThreadingHTTPServer(address, CompostHandler)
    url = "http://127.0.0.1:%d" % address[1]
    print("Compost está activo solo en este equipo: %s" % url)
    print("Las fotos y modelos se guardan en: %s" % DATA_ROOT)
    ready, message = engine_ready()
    print("Motor TripoSR: %s" % message)
    if os.environ.get("COMPOST_NO_BROWSER") != "1":
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nCerrando Compost.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
