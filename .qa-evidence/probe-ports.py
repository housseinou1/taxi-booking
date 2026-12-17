import socket

for port in (3001, 3002, 3003, 3000, 8000):
    sock = socket.socket()
    sock.settimeout(2)
    try:
        sock.connect(("127.0.0.1", port))
        print(port, "open")
    except Exception as exc:
        print(port, type(exc).__name__)
    finally:
        sock.close()
