# Miku Miku Beam – Realtime Hand Pose Recognition and Interactive Computer Vision Experience

Miku Miku Beam is a computer vision and machine learning project built with Python, inspired by Hatsune Miku.

It uses realtime hand tracking and a custom-trained Multilayer Perceptron (MLP) classifier to recognize a specific two-hand gesture. Once detected, a timed state machine manages pose confirmation, charging and beam activation.

The project also incorporates face detection and eye keypoint tracking, with a FastAPI backend and a browser-based frontend communicating through WebSockets.

Project Status: Core computer vision, machine learning, backend and frontend integration are functional. Realtime person segmentation, background replacement, particle compositing and several cinematic visual effects have been implemented. Visual sequencing, eye effects, audio integration and overall experience refinement are ongoing.

⸻

## Tech Stack

### Category / Technologies

* Language: Python 3
* Computer Vision: OpenCV, MediaPipe (Hand Landmarker, BlazeFace, Image Segmenter)
* Machine Learning: Scikit-learn (MLPClassifier), Joblib
* Data Processing: NumPy, CSV, Feature Normalization
* Backend: FastAPI
* Communication: WebSockets
* Concurrency: Asyncio, ThreadPoolExecutor
* Frontend: HTML, CSS, JavaScript, HTML Canvas

⸻

## How the ML Pipeline Works

1. Data Collection (train.py)

* Captures 21 hand landmarks (x and y coordinates) per hand through a webcam.
* Normalizes coordinates relative to the wrist.
* Scales coordinates using the maximum absolute value.
* Stores labeled training samples in poses.csv.
* Uses 0 for normal poses and 1 for the beam pose.

2. Model Training (train.py)

* Trains a custom Multilayer Perceptron classifier using Scikit-learn.
* Uses MLPClassifier(hidden_layer_sizes=(64, 32)).
* Exports the trained model as pose_model.pkl using Joblib.

3. Realtime Inference (Miku.py)

* Detects up to two hands and a face using MediaPipe.
* Extracts eye keypoints from face detections.
* Uses the trained classifier to recognize hand poses.
* Requires both hands to match the beam pose before activation.
* Calculates the midpoint between both index fingertips as a target coordinate.

4. Beam State Machine

A timed state machine manages the activation sequence:

* Idle: Confirms the detected pose for 2 seconds.
* Charging: Runs a 5-second charge countdown.
* Firing: Activates the beam after successful confirmation and charging.

Additional behavior:

* charge_progress tracks charging progress from 0.0 to 1.0.
* A 0.15-second dropout tolerance prevents brief detection interruptions from immediately resetting the charging sequence.

⸻

## System Architecture

The application is divided into three main components.

1. Computer Vision & Machine Learning

Miku.py

* Handles webcam capture and frame processing.
* Performs hand and face detection.
* Classifies hand poses using the trained ML model.
* Manages the beam activation state machine.

2. Backend & WebSocket Communication

server.py

* Runs the FastAPI application.
* Manages camera capture and vision processing.
* Uses a dedicated single-worker ThreadPoolExecutor to keep blocking operations outside the asynchronous event loop.
* Encodes processed frames into JPEG images.
* Sends video frames as binary WebSocket messages.
* Transmits detection results as JSON messages.
* Handles WebSocket disconnections and resource cleanup.

3. Frontend

### frontend/

* Connects to the backend through WebSockets.
* Receives processed webcam frames and detection data.
* Renders the incoming video stream using HTML Canvas.
* Displays application status and detection information.
* Handles connection status and reconnection.

⸻

## Realtime Background Replacement & Compositing

* Uses MediaPipe Image Segmenter to separate the user from the original webcam background in realtime.
* Replaces the original background with a custom bright, icy blue-white visual.
* Uses a custom hand mask based on hand landmarks to improve visibility around the hands and fingers.
* Combines the person segmentation mask and hand mask to preserve the user’s silhouette.
* Uses separate canvas layers for the camera feed, replacement background, visual effects and particles.
* Implements an animated particle system with independently rendered floating particles.
* Includes silhouette cleanup to remove unwanted edge artifacts.

### Cinematic Visual Effects

The browser frontend also contains a custom HTML Canvas-based visual effects system.

Implemented effects include:

* Cinematic moving light beams: Simulates bright light beams travelling across the scene and intersecting the user’s silhouette.
* Radial anime speed lines: Generates randomized radial streaks that rapidly change their arrangement to create an anime-inspired impact effect.
* Background light burst: Adds a soft white and pale blue backlight behind the subject.
* Particle compositing: Renders floating luminous particles over the scene.

These effects are currently being refined and integrated into the overall charging and firing sequence. Their activation timing and visual transitions are still under development.

### Background Replacement Notes

Background replacement works without a physical green screen. However, lighting conditions can affect segmentation accuracy. Even lighting can help reduce artifacts, while a green screen may further improve background removal.

⸻

## Communication Flow

Webcam
  |
  v
Camera
  |
  v
VisionProcessor
  |
  v
Frame Processing
  |
  v
JPEG Encoding + Detection Data
  |
  v
FastAPI WebSocket
  |
  v
Browser Frontend
  |
  v
Canvas Rendering & Interface Updates

⸻

## WebSocket Testing

A separate test client (test_ws.py) connects to the backend and:

* Receives processed webcam frames.
* Decodes JPEG binary data using OpenCV.
* Displays the incoming webcam stream.
* Receives and reads JSON detection results.
* Handles server error messages.

This allows the backend’s streaming functionality to be tested independently of the browser.

⸻

## Installation and Setup

### Requirements

* Python 3
* A working webcam
* A modern web browser

1. Clone the repository

git clone <YOUR_REPOSITORY_URL>
cd Miku-Miku-Beam

2. Install dependencies

pip install -r requirements.txt

3. Run the standalone vision application

python Miku.py

The application automatically downloads the required MediaPipe model assets if they are missing.

Press q to exit the webcam window.

4. Run the browser application

Start the FastAPI backend:

python -m uvicorn server:app --host 127.0.0.1 --port 8000 --log-level warning --ws-per-message-deflate false

Open the application in your browser:

http://127.0.0.1:8000/app/

The frontend connects to the backend through the /ws WebSocket endpoint.

5. Test the WebSocket stream independently

With the backend server running, open another terminal:

python test_ws.py

The test client connects to the WebSocket endpoint and displays the processed webcam stream.

Press q to close the preview window.
────────

## Project Structure

Miku/
├── frontend/
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   ├── effects.js
│   └── segmenter.js
├── Miku.py
├── train.py
├── server.py
├── test_ws.py
├── poses.csv
├── pose_model.pkl
├── requirements.txt
├── .gitignore
├── LICENSE
└── README.md

────────

## Development Status

### Completed

* [x] Hand landmark collection
* [x] Custom hand-pose classifier training
* [x] Real-time hand-pose recognition
* [x] Face and eye-keypoint detection
* [x] Miku Miku Beam state machine
* [x] Camera and vision processor separation
* [x] FastAPI backend integration
* [x] WebSocket video streaming
* [x] JSON detection-data transmission
* [x] WebSocket test client
* [x] Browser-based frontend
* [x] Frontend and backend WebSocket integration
* [x] Real-time person segmentation and background replacement
* [x] Custom hand masking for improved hand visibility
* [x] Multi-layer canvas compositing
* [x] Animated background particle system
* [x] Cinematic moving light beam effect
* [x] Randomized radial anime speed-line effect
* [x] Soft background light burst
* [x] Silhouette edge artifact cleanup

### Planned Improvements

* [] Refine effect activation according to the idle, charging and firing states.
* [] Ensure background replacement, particles and visual effects activate at the appropriate moments.
* [] Implement spinning star-eye visual effects.
* [] Add a cinematic camera zoom toward the user’s face during firing.
* [] Synchronize visual effects and transitions with the beam activation sequence.
* [] Add synchronized audio and music.
* [] Improve eye tracking and visual interactions.
* [] Implement the ending sequence and visual fade-out.
* [] Refine the overall interactive experience.

────────

## Motivation

Inspired by Hatsune Miku’s iconic Miku Miku Beam, this project started as an exploration of realtime computer vision, machine learning and interactive experiences.

The goal is to turn a simple hand gesture into something more expressive: an experience where computer vision becomes the bridge between human movement and digital interaction.

Built with Python, curiosity and a little bit of magic and imagination.

You’ll witness how brightly and beautifully you shine.
