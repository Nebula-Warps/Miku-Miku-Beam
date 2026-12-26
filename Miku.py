from pathlib import Path
import urllib.request
import time
import itertools
import json
import cv2
import joblib
import mediapipe as mp

CONFIRM_SECONDS = 2.0      # Hold pose 2s to start the song/charging phase
CHARGE_SECONDS = 5.0       # 5s countdown ("And now it's time... 1, 2, 3, ready?")
DROPOUT_TOLERANCE = 0.15


BASE_DIR = Path(__file__).resolve().parent

MODELS = {
    "hand_landmarker.task": "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    "blaze_face_short_range.tflite": "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
}

for filename, url in MODELS.items():
    file_path = BASE_DIR / filename
    if not file_path.exists():
        print(f"Downloading {filename}...")
        urllib.request.urlretrieve(url, file_path)
        print(f"Saved {filename}!")

HAND_MODEL = str(BASE_DIR / "hand_landmarker.task")
FACE_MODEL = str(BASE_DIR / "blaze_face_short_range.tflite")

# Load your trained pose model
pose_model = joblib.load(BASE_DIR / "pose_model.pkl")

def normalize_landmarks(hand_landmarks):
    coords = []
    for lm in hand_landmarks:
        coords.append([lm.x, lm.y])
    base_x, base_y = coords[0][0], coords[0][1]
    relative = []
    for x, y in coords:
        relative.append([x - base_x, y - base_y])
    flat = list(itertools.chain.from_iterable(relative))
    max_val = max(list(map(abs, flat))) or 1.0
    normalized = []
    for n in flat:
        normalized.append(n / max_val) 
    return normalized


BaseOptions = mp.tasks.BaseOptions
HandLandmarker = mp.tasks.vision.HandLandmarker
HandLandmarkerOptions = mp.tasks.vision.HandLandmarkerOptions
FaceDetector = mp.tasks.vision.FaceDetector
FaceDetectorOptions = mp.tasks.vision.FaceDetectorOptions
VisionRunningMode = mp.tasks.vision.RunningMode

hand_options = HandLandmarkerOptions(
    base_options=BaseOptions(model_asset_path=HAND_MODEL),
    running_mode=VisionRunningMode.VIDEO,
    num_hands=2,
)

face_options = FaceDetectorOptions(
    base_options=BaseOptions(model_asset_path=FACE_MODEL),
    running_mode=VisionRunningMode.VIDEO,
    min_detection_confidence=0.5,
)

def update_beam(raw_detected, state):
    now = time.monotonic()

    if raw_detected:
        state["last_seen_time"] = now
        if state["pose_start_time"] is None:
            state["pose_start_time"] = now

        held_time = now - state["pose_start_time"]

        if held_time < CONFIRM_SECONDS:
            state["phase"] = "idle"
            state["charge_progress"] = 0.0
            state["beam_active"] = False
        elif held_time < (CONFIRM_SECONDS + CHARGE_SECONDS):
            state["phase"] = "charging"
            # Progress goes from 0.0 to 1.0 over the 5-second countdown
            state["charge_progress"] = round((held_time - CONFIRM_SECONDS) / CHARGE_SECONDS, 2)
            state["beam_active"] = False
        else:
            state["phase"] = "firing"
            state["charge_progress"] = 1.0
            state["beam_active"] = True
    else:
        # Cancels immediately if pose is lost beyond blur tolerance
        if state["last_seen_time"] is not None and (now - state["last_seen_time"]) > DROPOUT_TOLERANCE:
            state["pose_start_time"] = None
            state["last_seen_time"] = None
            state["phase"] = "idle"
            state["charge_progress"] = 0.0
            state["beam_active"] = False

    return state

class VisionProcessor:
    def __init__(self):
        self.landmarker = HandLandmarker.create_from_options(hand_options)
        self.face_detector = FaceDetector.create_from_options(face_options)
        self.start_time = time.monotonic()
        self.beam_state = {
                    "pose_start_time": None,
                    "last_seen_time": None,
                    "phase": "idle",
                    "charge_progress": 0.0,
                    "beam_active": False,
                }

    def process(self, frame):
        raw_detected = False
        timestamp_ms = int((time.monotonic() - self.start_time) * 1000)
        
        frame = cv2.flip(frame, 1)
        rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)

        hand_result = self.landmarker.detect_for_video(mp_image, timestamp_ms)
        face_result = self.face_detector.detect_for_video(mp_image, timestamp_ms)
            
        h, w, _= frame.shape
        target_x, target_y = 0.5, 1.0
            
        # 1. Check Hand Landmarks & Predict Pose
        if hand_result.hand_landmarks:
            pose_matches = 0
            for hand_landmarks in hand_result.hand_landmarks:
                norm_data = normalize_landmarks(hand_landmarks)
                if pose_model.predict([norm_data])[0] == 1:
                    pose_matches += 1
            
                for index, lm in enumerate(hand_landmarks):
                    cx, cy = int(lm.x * w), int(lm.y * h)
                    color = (133, 21, 224) if index in (4, 8, 12, 16, 20) else (217, 194, 57)
                    cv2.circle(frame, (cx, cy), 5, color, -1)
            
            # Requires BOTH hands in the pose (two-hand mode only)
            if pose_matches == 2:
                raw_detected = True
                # Aim at the midpoint between both hands' index fingertips
                h1_tip = hand_result.hand_landmarks[0][8]
                h2_tip = hand_result.hand_landmarks[1][8]
                target_x = (h1_tip.x + h2_tip.x) / 2
                target_y = (h1_tip.y + h2_tip.y) / 2
            
            
        # 2. Draw Eyes & Fire Miku Miku Beam!
        left_eye_pos = None
        right_eye_pos = None
            
        if face_result.detections:
            detection = face_result.detections[0]
            right_eye = detection.keypoints[0]
            left_eye = detection.keypoints[1]
            
            right_eye_pos = [round(right_eye.x, 4), round(right_eye.y, 4)]
            left_eye_pos = [round(left_eye.x, 4), round(left_eye.y, 4)]
            
            rx, ry = int(right_eye.x * w), int(right_eye.y * h)
            lx, ly = int(left_eye.x * w), int(left_eye.y * h)
            cv2.circle(frame, (rx, ry), 6, (255, 255, 0), -1)
            cv2.circle(frame, (lx, ly), 6, (255, 255, 0), -1)
        
        update_beam(raw_detected, self.beam_state)
        
        result_data = {
            "phase": self.beam_state["phase"],                       # idle, charging or firing
            "beam": self.beam_state["beam_active"],                  # When firing = True
            "charge_progress": self.beam_state["charge_progress"],   # goes from 0.0 to 1.0 during the 5s song
            "left_eye": left_eye_pos,
            "right_eye": right_eye_pos,
            "target": [round(target_x, 4), round(target_y, 4)],
        }
        return frame, result_data

    def close(self):
        self.landmarker.close()
        self.face_detector.close()

class Camera:
    def __init__(self, index=0, fps=60):
        self.cap = cv2.VideoCapture(index)
        self.cap.set(cv2.CAP_PROP_FPS, fps)
        if not self.cap.isOpened():
            raise RuntimeError("Smth's wrong with your webcam")
            return

    def read(self):
        ret, frame = self.cap.read()
        if not ret:
            print("Failed to grab frame. Please try again.")
            return
        else:
            return frame

    def release(self):
        self.cap.release()


def main():
    camera = None
    processor = None
    try:
        camera = Camera()
        processor = VisionProcessor()

        while True:
            frame = camera.read()
            if frame is None:
                print("Failed to grab frame. Please try again.")
                break

            frame, result_data = processor.process(frame)

            if result_data["beam"]:
                text = "MIKU MIKU BEAM!!"
                pos = (30, 60)
                font = cv2.FONT_HERSHEY_TRIPLEX 

                cv2.putText(frame, text, pos, font, 1.1, (0, 0, 0), 6, cv2.LINE_AA)
                cv2.putText(frame, text, pos, font, 1.1, (187, 197, 57), 2, cv2.LINE_AA)


            cv2.imshow("Miku Miku Beam", frame)
            if cv2.waitKey(1) & 0xFF == ord('q'):
                break

    except Exception as e:
        print(f"Something is wrong: {e}")

    finally:
        if camera is not None:
            camera.release()
        cv2.destroyAllWindows()
        if processor is not None:
            processor.close()

if __name__ == "__main__":
    main()       