import brotli
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

_COMPRESSIBLE = (
    "application/json",
    "text/plain",
    "text/html",
    "text/css",
    "application/javascript",
    "image/svg+xml",
)


class BrotliMiddleware:
    """Compress eligible HTTP responses with Brotli when client sends Accept-Encoding: br."""

    def __init__(self, app: ASGIApp, minimum_size: int = 512, quality: int = 4) -> None:
        self.app = app
        self.minimum_size = minimum_size
        self.quality = quality

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        accept = Headers(scope=scope).get("accept-encoding", "")
        if "br" not in accept.lower():
            await self.app(scope, receive, send)
            return

        initial_message: Message | None = None
        body_chunks: list[bytes] = []
        bypass = False

        async def send_wrapper(message: Message) -> None:
            nonlocal initial_message, bypass
            if message["type"] == "http.response.start":
                headers = Headers(raw=message.get("headers", []))
                content_type = headers.get("content-type", "").split(";")[0].strip().lower()
                if (
                    "content-encoding" in headers
                    or message.get("status", 200) < 200
                    or message.get("status", 200) in (204, 304)
                    or not any(content_type.startswith(ct) for ct in _COMPRESSIBLE)
                ):
                    bypass = True
                    await send(message)
                    return
                initial_message = message
                return

            if message["type"] == "http.response.body":
                if bypass:
                    await send(message)
                    return
                body_chunks.append(message.get("body", b""))
                if message.get("more_body", False):
                    return
                assert initial_message is not None
                raw_body = b"".join(body_chunks)
                headers = MutableHeaders(raw=initial_message["headers"])
                if len(raw_body) >= self.minimum_size:
                    compressed = brotli.compress(raw_body, quality=self.quality)
                    if len(compressed) < len(raw_body):
                        raw_body = compressed
                        headers["Content-Encoding"] = "br"
                        headers["Content-Length"] = str(len(raw_body))
                        vary = headers.get("Vary", "")
                        if "accept-encoding" not in vary.lower():
                            headers["Vary"] = f"{vary}, Accept-Encoding".strip(", ")
                await send(initial_message)
                await send({"type": "http.response.body", "body": raw_body, "more_body": False})

        await self.app(scope, receive, send_wrapper)
