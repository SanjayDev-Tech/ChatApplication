from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Request
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware
from typing import List, Dict
from database import init_db, save_message, get_history, save_reaction
import json

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

# DB initialize karo
init_db()

# Room-wise connections: { "room_name": [ws1, ws2, ...] }
rooms: Dict[str, List[dict]] = {}


@app.get("/")
async def home(request: Request):
    return templates.TemplateResponse(request=request, name="index.html")


@app.websocket("/message")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    current_room = None
    current_user = None

    try:
        while True:
            data = await websocket.receive_text()
            msg = json.loads(data)
            mtype = msg.get("type")

            # --- JOIN ---
            if mtype == "join":
                current_room = msg.get("room", "general")
                current_user = {
                    "ws":    websocket,
                    "name":  msg["name"],
                    "emoji": msg["emoji"],
                    "color": msg["color"],
                    "status": "online"
                }

                # Room mein add karo
                if current_room not in rooms:
                    rooms[current_room] = []
                rooms[current_room].append(current_user)

                # Purani history bhejo sirf is user ko
                history = get_history(current_room)
                await websocket.send_text(json.dumps({
                    "type": "history",
                    "messages": [
                        {
                            "id":       r[0],
                            "name":     r[1],
                            "emoji":    r[2],
                            "color":    r[3],
                            "text":     r[4],
                            "reaction": r[5],
                            "time":     r[6]
                        }
                        for r in history
                    ]
                }))

                # Online users ki list bhejo
                await broadcast_users(current_room)

                # Doosron ko batao
                await broadcast(current_room, {
                    "type":  "system",
                    "text":  f"{msg['emoji']} {msg['name']} joined the room"
                }, exclude=websocket)

            # --- MESSAGE ---
            elif mtype == "message":
                room  = msg.get("room", "general")
                msg_id = save_message(room, msg["name"], msg["emoji"], msg["color"], msg["text"])
                payload = {
                    "type":     "message",
                    "id":       msg_id,
                    "name":     msg["name"],
                    "emoji":    msg["emoji"],
                    "color":    msg["color"],
                    "text":     msg["text"],
                    "reaction": "",
                    "time":     ""
                }
                await broadcast(room, payload, exclude=None)

            # --- REACTION ---
            elif mtype == "reaction":
                room = msg.get("room", "general")
                save_reaction(msg["msg_id"], msg["reaction"])
                await broadcast(room, {
                    "type":     "reaction",
                    "msg_id":   msg["msg_id"],
                    "reaction": msg["reaction"]
                }, exclude=None)

            # --- TYPING ---
            elif mtype == "typing":
                room = msg.get("room", "general")
                await broadcast(room, {
                    "type":  "typing",
                    "name":  msg["name"],
                    "emoji": msg["emoji"]
                }, exclude=websocket)

    except WebSocketDisconnect:
        if current_room and current_user:
            rooms[current_room] = [
                u for u in rooms[current_room]
                if u["ws"] != websocket
            ]
            await broadcast_users(current_room)
            await broadcast(current_room, {
                "type": "system",
                "text": f"{current_user['emoji']} {current_user['name']} left the room"
            }, exclude=None)


async def broadcast(room: str, payload: dict, exclude):
    if room not in rooms:
        return
    dead = []
    for user in rooms[room]:
        if user["ws"] == exclude:
            continue
        try:
            await user["ws"].send_text(json.dumps(payload))
        except Exception:
            dead.append(user)
    for u in dead:
        rooms[room].remove(u)


async def broadcast_users(room: str):
    if room not in rooms:
        return
    user_list = [
        {"name": u["name"], "emoji": u["emoji"], "color": u["color"]}
        for u in rooms[room]
    ]
    await broadcast(room, {"type": "users", "users": user_list}, exclude=None)