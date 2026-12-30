#!/data/data/com.termux/files/usr/bin/bash
# Start de Dart Trainer server op je telefoon (Termux).
cd "$(dirname "$0")"
command -v termux-wake-lock >/dev/null && termux-wake-lock   # telefoon laat de server niet slapen
git pull --ff-only 2>/dev/null && echo "Bijgewerkt naar de nieuwste versie."
python server.py
