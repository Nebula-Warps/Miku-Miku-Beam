# Miku Miku Beam — Realtime Hand Pose Recognition

A computer vision and machine learning project built with Python. It collects hand landmarks through a webcam, trains a custom Multi-Layer Perceptron (MLP) classifier and uses real-time inference to recognize a two-hand Miku Miku Beam pose.

The system also detects faces and eye keypoints while a timed state machine manages pose confirmation, charging and beam activation.

Project Status: It's currently in development.

## Tech Stack

* Language: Python 3
* Computer Vision: OpenCV, MediaPipe (Hand Landmarker + BlazeFace)
* Machine Learning: Scikit-learn (MLPClassifier), Joblib
* Data Processing: NumPy, CSV, feature normalization
* Backend: FastAPI, WebSockets
* Concurrency: Asyncio, ThreadPoolExecutor

## How the ML Pipeline Works

1. Data Collection (train.py)

* Captures 21 hand landmarks (x, y coordinates) per hand through a webcam.
* Normalizes coordinates relative to the wrist.
* Scales the coordinates using the maximum absolute value.
* Stores labeled training samples in poses.csv.
* Uses 0 for normal poses and 1 for the beam pose.

2. Model Training (train.py)

* Trains a custom Multi-Layer Perceptron classifier using Scikit-learn.
* Uses MLPClassifier(hidden_layer_sizes=(64, 32)).
* Exports the trained model as pose_model.pkl using Joblib.

3. Real-Time Inference (Miku.py)

* Detects up to two hands and a face using MediaPipe.
* Extracts eye keypoints from face detections.
* Uses the trained classifier to recognize hand poses.
* Requires both hands to match the beam pose before activation.
* Calculates the midpoint between both index fingertips as a target coordinate.

4. Beam State Machine

The system uses a timed state machine with three phases:

## Phase	Behavior
Idle	Confirms the pose for 2 seconds
Charging	Runs a 5-second charge countdown
Firing	Activates the beam after 7 seconds of continuous pose detection

## Additional behavior:

* charge_progress tracks charging from 0.0 to 1.0.
* A 0.15-second dropout tolerance prevents brief detection interruptions from immediately resetting the charge.

## Backend & WebSocket Communication

The project now includes a FastAPI backend that separates camera capture and vision processing from the communication layer.

## Architecture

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
JPEG Encoding
   |
   v
FastAPI WebSocket
   |
   v
Frontend (planned)

## Backend Features

* Separated camera capture from vision processing using a dedicated Camera class.
* Integrated the reusable VisionProcessor class.
* Implemented a FastAPI WebSocket endpoint at /ws.
* Streams processed webcam frames as JPEG-encoded binary data.
* Transmits hand-pose detection results as JSON.
* Uses a dedicated single-worker ThreadPoolExecutor for camera and vision processing.
* Handles WebSocket disconnections and errors.
* Includes resource cleanup for the camera, vision processor, and executor.

## WebSocket Testing

A separate test client (test_ws.py) connects to the backend and:

* Receives processed webcam frames.
* Decodes JPEG binary data using OpenCV.
* Displays the incoming video stream.
* Receives and reads JSON detection results.
* Handles server error messages.

## Installation and Setup

### Requirements

* Python 3
* A working webcam

### Install dependencies

* pip install -r requirements.txt

### Run the standalone vision application

* python Miku.py

The application downloads the required MediaPipe model assets automatically if they are missing.

* Press q to exit the webcam window.

## Run the FastAPI backend

### Start the backend server:

* uvicorn server:app --reload

The server runs locally, and the WebSocket endpoint is available at:

ws://localhost:8000/ws

## Test the WebSocket stream

With the backend server running, open another terminal and execute:

* python test_ws.py

The test client connects to the WebSocket endpoint and displays the processed webcam stream.

Press q to close the preview window.

## ##Project Structure

Miku/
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

## Development Status

### Completed

* [x]	Hand landmark collection
* [x]	Custom hand-pose classifier training
* [x]	Real-time hand-pose recognition
* [x]	Face and eye-keypoint detection
* [x]	Miku Miku Beam state machine
* [x]	Camera and vision processor separation
* [x]	FastAPI backend integration
* [x]	WebSocket video streaming
* [x]	JSON detection-data transmission
* [x]	WebSocket test client

### Planned Development

* [ ]	Build an interactive frontend.
* [ ]	Implement real-time visual effects.
* [ ]	Add synchronized audio.
* [ ]	Synchronize visual effects, audio, and detection states.
* [ ]	Develop the complete Miku Miku Beam experience.

## Motivation

Inspired by Hatsune Miku’s Miku Miku Beam this project explores real-time computer vision, machine learning and interactive experiences.

The goal is to turn a simple hand gesture into something magical.

⸻

Built with Python, curiosity, and a little bit of magic and imagination.
