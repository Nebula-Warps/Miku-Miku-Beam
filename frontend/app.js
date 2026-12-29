// Page elements
const canvas = document.getElementById("video");
const ctx = canvas.getContext("2d");
const statusText = document.getElementById("status");
const messageText = document.getElementById("message");
const reconnectButton = document.getElementById("reconnect");

// State
let socket = null;
let pendingJpeg = null;  // a picture still waiting for its JSON
let latest = null;       // newest complete {jpeg, data} pair not yet drawn
let drawing = false;     // true while a picture is being decoded

// Connection
function connect() {
  pendingJpeg = null;
  latest = null;
  messageText.textContent = "";
  reconnectButton.hidden = true;
  setStatus("connecting", "Connecting");

  // Use the same host and port that served this page
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  socket = new WebSocket(`${scheme}//${location.host}/ws`);

  socket.onopen = () => setStatus("connected", "Connected");
  socket.onmessage = handleMessage;

  socket.onerror = () => {
    messageText.textContent =
      "Connection problem. Check that the server is running.";
  };

  socket.onclose = () => {
    setStatus("disconnected", "Disconnected");
    reconnectButton.hidden = false;
  };
}

function setStatus(state, label) {
  statusText.dataset.state = state;
  statusText.textContent = label;
}

// Incoming messages: a JPEG (binary) followed by its JSON (text)
function handleMessage(event) {
  if (typeof event.data !== "string") {
    pendingJpeg = event.data;  // a Blob holding the JPEG
    return;
  }

  let data;
  try {
    data = JSON.parse(event.data);
  } catch {
    console.warn("Ignored a message that was not valid JSON");
    return;
  }

  if (data.error) {
    messageText.textContent = `Server error: ${data.error}`;
    socket.close();
    return;
  }

  if (pendingJpeg) {
    latest = { jpeg: pendingJpeg, data };
    pendingJpeg = null;
    drawLatest();
  }
}

// Drawing. If frames arrive faster than we can draw, older ones are skipped
async function drawLatest() {
  if (drawing) return;
  drawing = true;

  while (latest) {
    const { jpeg, data } = latest;
    latest = null;

    try {
      const image = await createImageBitmap(jpeg);

      // Match the canvas to the camera's resolution
      if (canvas.width !== image.width || canvas.height !== image.height) {
        canvas.width = image.width;
        canvas.height = image.height;
        resizeEffectsLayer(image.width, image.height);
      }

      ctx.drawImage(image, 0, 0);

      if (window.segmentFrame){
        window.segmentFrame(image, data);
      }

      image.close();  // free the memory

      showData(data);
    } catch (error) {
      console.warn("Could not draw a frame:", error);
    }
  }

  drawing = false;
}

// 6. Detection data (field names come from VisionProcessor.process)
function showData(data) {
  setText("phase", data.phase);
  setText("beam", data.beam ? "on" : "off");
  setText("charge", `${Math.round(data.charge_progress * 100)}%`);
  setText("left-eye", formatPoint(data.left_eye));
  setText("right-eye", formatPoint(data.right_eye));
  setText("target", formatPoint(data.target));
  renderEffects(data);
  console.log("Detected hands:", data.hands);
}

function setText(id, value) {
  document.getElementById(id).textContent = value;
}

// Points are [x, y] fractions of the frame, or null if no face was found
function formatPoint(point) {
  if (!point) return "not detected";
  return `x ${point[0].toFixed(2)}, y ${point[1].toFixed(2)}`;
}

// 7. Start
reconnectButton.addEventListener("click", connect);
connect();