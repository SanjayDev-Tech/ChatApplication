import sqlite3

DB = "chat.db"

def init_db():
    conn = sqlite3.connect(DB)
    c = conn.cursor()
    c.execute('''
        CREATE TABLE IF NOT EXISTS messages (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            room     TEXT    NOT NULL,
            name     TEXT    NOT NULL,
            emoji    TEXT    NOT NULL,
            color    TEXT    NOT NULL,
            text     TEXT    NOT NULL,
            reaction TEXT    DEFAULT '',
            time     DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    conn.commit()
    conn.close()

def save_message(room, name, emoji, color, text):
    conn = sqlite3.connect(DB)
    c = conn.cursor()
    c.execute(
        "INSERT INTO messages (room, name, emoji, color, text) VALUES (?,?,?,?,?)",
        (room, name, emoji, color, text)
    )
    msg_id = c.lastrowid
    conn.commit()
    conn.close()
    return msg_id

def get_history(room, limit=50):
    conn = sqlite3.connect(DB)
    c = conn.cursor()
    c.execute(
        "SELECT id, name, emoji, color, text, reaction, time FROM messages WHERE room=? ORDER BY id DESC LIMIT ?",
        (room, limit)
    )
    rows = c.fetchall()
    conn.close()
    return list(reversed(rows))

def save_reaction(msg_id, reaction):
    conn = sqlite3.connect(DB)
    c = conn.cursor()
    c.execute("UPDATE messages SET reaction=? WHERE id=?", (reaction, msg_id))
    conn.commit()
    conn.close()