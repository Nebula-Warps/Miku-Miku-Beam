import csv, itertools, time
from pathlib import Path
import cv2, joblib
import numpy as np
import mediapipe as mp
from sklearn.neural_network import MLPClassifier


BASE_DIR = Path(__file__).resolve().parent
HAND_MODEL = str(BASE_DIR / "hand_landmarker.task")

def normalize_landmarks(hand_landmarks):
    # Note: mp.tasks gives a direct list of landmarks (no .landmark attribute)
    coords = [[lm.x, lm.y] for lm in hand_landmarks]
    base_x, base_y = coords[0][0], coords[0][1]
    relative = [[x - base_x, y - base_y] for x, y in coords]
    flat = list(itertools.chain.from_iterable(relative))
    max_val = max(list(map(abs, flat))) or 1.0
    return [n / max_val for n in flat]

options = mp.tasks.vision.HandLandmarkerOptions(
    base_options=mp.tasks.BaseOptions(model_asset_path=HAND_MODEL),
    running_mode=mp.tasks.vision.RunningMode.VIDEO,
    num_hands=1,
)

camera = cv2.VideoCapture(0)
start_time = time.time()
csv_path = BASE_DIR / "poses.csv"

print("HOLD '0' for normal hand | HOLD '1' for Miku Beam pose | PRESS 'q' to train & quit")

with mp.tasks.vision.HandLandmarker.create_from_options(options) as landmarker:
    while True:
        ret, frame = camera.read()
        if not ret:
            break
        frame = cv2.flip(frame, 1)
        rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
        timestamp = int((time.time() - start_time) * 1000)

        result = landmarker.detect_for_video(mp_image, timestamp)

        key = cv2.waitKey(1) & 0xFF
        if result.hand_landmarks:
            landmarks = result.hand_landmarks[0]
            data = normalize_landmarks(landmarks)
            if key in (ord("0"), ord("1")):
                label = int(chr(key))
                with open(csv_path, "a", newline="") as f:
                    csv.writer(f).writerow([label] + data)
                cv2.putText(frame, f"RECORDING POSE {label}", (20, 50), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 255, 0), 2)
        cv2.imshow("Training", frame)
        if key == ord("q"):
            break

camera.release()
cv2.destroyAllWindows()

# Train immediately on quit
if csv_path.exists():
    dataset = np.loadtxt(csv_path, delimiter=',')
    X, y = dataset[:, 1:], dataset[:, 0]
    model = MLPClassifier(hidden_layer_sizes=(64, 32), max_iter=500, random_state=42)
    model.fit(X, y)
    joblib.dump(model, BASE_DIR / "pose_model.pkl")
    print("Done! Saved pose_model.pkl")