# Miku Miku Beam — Realtime Hand Pose Recognition

A computer vision and machine learning project built with Python. It collects hand landmarks through a webcam, trains a custom Multi-Layer Perceptron (MLP) classifier and uses real-time inference to recognize a two hand Miku Miku Beam pose.

The system also detects faces and eye keypoints while a timed state machine manages pose confirmation, charging and also beam activation.

Project Status: Currently in development.

## Tech Stack

* Language: Python 3
* Computer Vision: OpenCV, MediaPipe (Hand Landmarker + BlazeFace)
* Machine Learning: Scikit-learn (MLPClassifier), Joblib
* Data Processing: NumPy, CSV, feature normalization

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

Phase    Behavior
Idle    Confirms the pose for 2 seconds
Charging    Runs a 5-second charge countdown
Firing    Activates the beam after 7 seconds of continuous pose detection

Additional behavior:

* charge_progress tracks charging from 0.0 to 1.0.
* A 0.15-second dropout tolerance prevents brief detection interruptions from immediately resetting the charge.

## Installation and Setup

### Requirements

* Python 3
* A working webcam

### Install dependencies

* pip install opencv-python mediapipe scikit-learn joblib numpy

### Run the application

* python Miku.py

* The application downloads the required MediaPipe model assets automatically if they are missing.

* Press q to exit the webcam window.

## Project Structure

Miku/
├── Miku.py
├── train.py
├── poses.csv
├── pose_model.pkl
└── README.md

## Motivation

Inspired by Hatsune Miku’s Miku Miku Beam, this project explores real-time computer vision, machine learning and interactive experiences.

The goal is to turn a simple hand gesture into something magical.

## Planned Development

* Separate camera capture from vision processing.
* Introduce a FastAPI backend and WebSocket communication.
* Build an interactive frontend.
* Add synchronized visual effects and audio.
* Create a complete Miku Miku Beam experience.

⸻

Built with Python, curiosity and a little bit of magic and imagination.
