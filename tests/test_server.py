import json
import threading
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer

from server import CompostHandler, parse_multipart


class MultipartTests(unittest.TestCase):
    def test_reads_photo_upload(self):
        boundary = "compost-test-boundary"
        body = (
            "--" + boundary + "\r\n"
            'Content-Disposition: form-data; name="photos"; filename="front.jpg"\r\n'
            "Content-Type: image/jpeg\r\n\r\n"
        ).encode("ascii") + b"image-bytes" + (
            "\r\n--" + boundary + "--\r\n"
        ).encode("ascii")

        result = parse_multipart("multipart/form-data; boundary=" + boundary, body)

        self.assertEqual(len(result), 1)
        self.assertEqual(result[0][0], "photos")
        self.assertEqual(result[0][1], "front.jpg")
        self.assertEqual(result[0][2], b"image-bytes")

    def test_ignores_non_photo_fields(self):
        boundary = "compost-fields"
        body = (
            "--" + boundary + "\r\n"
            'Content-Disposition: form-data; name="note"\r\n\r\n'
            "local test\r\n"
            "--" + boundary + "\r\n"
            'Content-Disposition: form-data; name="photos"; filename="back.png"\r\n'
            "Content-Type: image/png\r\n\r\n"
            "png-data\r\n"
            "--" + boundary + "--\r\n"
        ).encode("ascii")

        result = parse_multipart("multipart/form-data; boundary=" + boundary, body)

        self.assertEqual(len(result), 1)
        self.assertEqual(result[0][1], "back.png")


class StatusEndpointTests(unittest.TestCase):
    def test_status_reports_local_and_engine_state(self):
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), CompostHandler)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            connection = HTTPConnection("127.0.0.1", httpd.server_port, timeout=3)
            connection.request("GET", "/api/status")
            response = connection.getresponse()
            payload = json.loads(response.read().decode("utf-8"))
            connection.close()

            self.assertEqual(response.status, 200)
            self.assertTrue(payload["local_only"])
            self.assertIn("engine_ready", payload)
            self.assertFalse(payload["multiview_fusion"])
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=3)


if __name__ == "__main__":
    unittest.main()
