# Methodology & Challenges

## Architecture Choice
For this project, I chose to use the **MERN stack (MongoDB, Express, React, Node.js)** combined with **WebRTC** and **Socket.IO**.

1. **Streaming Protocol (WebRTC)**: I chose WebRTC because it's built exactly for this kind of real-time video streaming. It keeps latency under 200ms, which is much better than trying to send video over standard WebSockets. It also handles capturing the webcam and screen share natively through the browser without needing third-party plugins.
2. **Signaling Server (Node.js + Socket.IO)**: WebRTC needs a way for the two browsers to find each other (this is called signaling). I used Express and Socket.IO because Socket.IO makes it really easy to create "rooms" where the host and clients can exchange connection details. Once they connect, the actual video flows directly peer-to-peer, so the server doesn't get overloaded with video data.
3. **Frontend (React + Vite)**: React made it easy to manage the complex state of multiple video streams and peer connections using hooks. I separated the logic into custom hooks (`useSignaling` and `useTimestampCanvas`) to keep the components clean.
4. **Database (MongoDB)**: I used MongoDB to save the room IDs so they persist even if the server restarts. (I also added an in-memory fallback just in case the database isn't running locally).

---

## Challenges Faced & Solutions

### 1. The Timestamp Overlay
**The Problem**: The requirements explicitly stated that the timestamp had to be embedded *directly* into the visual feed before transmission, not just visually overlaid using CSS on the host side.
**The Solution**: I solved this using the HTML5 Canvas API. On the client side, I created a hidden video element to receive the raw webcam feed. Then, I used `requestAnimationFrame` to constantly draw that video frame onto a canvas, and drew the current time text (HH:MM:SS) on top of it. Finally, I used `canvas.captureStream()` to grab that combined canvas output as a brand new video stream and sent *that* over WebRTC.

### 2. Differentiating Webcam vs Screen Share on the Host
**The Problem**: When the host receives video tracks over WebRTC, it just gets incoming tracks. I had to figure out which track was the webcam and which was the screen share so I could display them in the correct video players on the dashboard.
**The Solution**: WebRTC groups tracks into `MediaStream` objects. I solved this by tracking the order they arrive. On the client side, I always add the webcam stream first, and the screen share stream second. On the host side, I listen for the `ontrack` event and assign the first stream ID it sees to the webcam player, and the second stream ID to the screen share player.

### 3. Connection Race Conditions
**The Problem**: Sometimes the client would try to send its WebRTC connection offer before the host was fully ready to receive it, causing the connection to fail and throw an SDP state error.
**The Solution**: I fixed this by adding a handshake step in Socket.IO. When a client joins the room, the server tells the host. The host then sets up its end of the connection and explicitly sends a `ready-for-offer` message back to that specific client. Only then does the client generate and send the WebRTC offer. This fixed all the timing bugs and made the connections 100% reliable.
