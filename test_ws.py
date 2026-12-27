import asyncio
import json
import cv2
import numpy as np
import websockets

async def test_client():
    uri = "ws://localhost:8000/ws"
    print(f"Connecting to {uri}...")

    async with websockets.connect(uri) as ws:
        print("Successfully connected. You can press 'q' in the preview window to quit.")

        frame_no = 0  # frame number/frame count

        while True:
            msg = await ws.recv()

            # to handle json txt messages like detection and beam state
            if isinstance(msg, str):
                data = json.loads(msg)

                if "error" in data:
                    print("Server error occured:", data["error"])
                    break
                if frame_no % 30 == 0:
                    print("json detected:", data)

            # to handle binary jpeg like processed camera frame
            elif isinstance(msg, bytes):
                frame_no += 1
                np_array = np.frombuffer(msg, dtype=np.uint8)
                frame = cv2.imdecode(np_array, cv2.IMREAD_COLOR)
                if frame is not None:
                    cv2.imshow("WebSocket Stream Testing", frame)
                    if cv2.waitKey(1) & 0xFF == ord("q"):
                        break

    cv2.destroyAllWindows()
    print("Disconnected successfully")

if __name__ == "__main__":
    asyncio.run(test_client())