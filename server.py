import asyncio
import cv2
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from Miku import Camera, VisionProcessor

app = FastAPI(title="Miku Miku Beam Backend")

# serve the files in frontend at http://localhost:8000/app/

FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"
app.mount("/app", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")

@app.get("/")

async def root():
    return {"status": "ok", "message": "Miku Miku Beam WebSocket server is running"}

def process_nextframe(camera: Camera, processor: VisionProcessor):
    frame = camera.read()
    if frame is None:
        return None, None

    processed_frame, result_data = processor.process(frame)

    success, buffer = cv2.imencode(".jpg", processed_frame, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
    if not success:
        return None, None

    return buffer.tobytes(), result_data


@app.websocket("/ws")

async def websocket_endpoint(websocket: WebSocket):
    # browsers send an origin header but test_ws.py does not
    origin = websocket.headers.get("origin")
    allowed_origins = {"http://localhost:8000", "http://127.0.0.1:8000"}
    if origin is not None and origin not in allowed_origins:
        await websocket.close(code=1008)                                # 1008 = policy violation
        return

    await websocket.accept()
    print("Frontend successfully connected")

    loop = asyncio.get_running_loop()
    executor = ThreadPoolExecutor(max_workers=1)
    camera = None
    processor = None

    try:
        camera = await loop.run_in_executor(executor, Camera)
        processor = await loop.run_in_executor(executor, VisionProcessor)

        while True:
            j_bytes, result_data = await loop.run_in_executor(executor, process_nextframe, camera, processor) # j means jpeg

            if j_bytes is None or result_data is None:
                await websocket.send_json({"error": "Failed to grab or encode frame. Please try again."})
                break

            await websocket.send_bytes(j_bytes)      # send processed video frame which is jpeg binary frame
            await websocket.send_json(result_data)  # send detection & beam state data which is json text frame
            await asyncio.sleep(0.001)              # yield to event loop so disconnect/control frames are processed smoothly

    except WebSocketDisconnect:
        print("Frontend has been disconnected successfully")
    except RuntimeError as e:
        print(f"A RuntimeError has occured: {e}")
        try:
            await websocket.send_json({"error": str(e)})
        except:
            pass
    except OSError as e:
        print(f"A Connection/OS error has occurred: {e}")
    except Exception as e:
        print(f"An unexpected Websocket error has occured: {e}")
    finally:
        try:
            if camera is not None:
                try:
                    await loop.run_in_executor(executor, camera.release)
                except Exception as e:
                    print(f"Camera cleanup has failed: {e}")
            if processor is not None:
                try:
                    await loop.run_in_executor(executor, processor.close)
                except Exception as e:
                    print(f"Processor cleanup has failed: {e}")
        finally:
            executor.shutdown(wait=True)
            print("Camera and VisionProcessor resources have been released.")