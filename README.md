# Dual-Stream Live Video Application

A real-time web application built with the MERN stack that captures your webcam and screen simultaneously, overlays a live timestamp on the video, and streams both feeds to a central host dashboard using WebRTC.

## 🚀 How to Run Locally

You will need two separate terminal windows to run the frontend and backend at the same time.

### 1. Start the Backend Server
Open a terminal, navigate to the `server` folder, install dependencies, and start the Node server:
```bash
cd server
npm install
npm start
```
*The backend signaling server will start on `http://localhost:3000`*

### 2. Start the Frontend App
Open a second terminal, navigate to the `client` folder, install dependencies, and start the React app:
```bash
cd client
npm install
npm run dev
```
*The React app will start on `http://localhost:5173`*

---

## 🧪 How to Test the Application

1. Open your browser and go to **http://localhost:5173**
2. A random Room ID will be generated for you. Click **"Open Host Dashboard"**. This is your monitoring screen.
3. Open a **second tab** in your browser and go to **http://localhost:5173** again.
4. Enter the **exact same Room ID** from the first tab and click **"Join as Client"**.
5. Click **"Start Streaming"** (your browser will ask you to allow camera and screen share permissions).
6. Switch back to your Host Dashboard tab — you will see your webcam (with a ticking clock embedded in it) and your screen playing live!

---

## 📁 Tech Stack
* **Frontend**: React (Vite)
* **Backend**: Node.js & Express
* **Real-time Video**: WebRTC
* **Signaling**: Socket.IO
* **Database**: MongoDB (used for room persistence)
* **Timestamp**: HTML5 Canvas API
