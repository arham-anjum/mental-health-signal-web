---
title: Mental Health Signal Web
emoji: 🧠
colorFrom: blue
colorTo: indigo
sdk: static
pinned: false
---

# Mental Health Signal (Web)

Browser-based mental health & wellness reflection dashboard with local client-side scoring (`Ordinal_Pipeline` / browser engine) and optional local FastAPI/ML backend support.

## Live Demo
- GitHub Pages: `https://arham-anjum.github.io/mental-health-signal-web/`

## Features
- Interactive reflection inputs (sleep, screen time, stress, and wellness presets)
- Theme switching and instant browser-side signal scoring
- Optional Python/FastAPI backend workflow (`main.py`, `Mental_Health_Model.pkl`, `requirements.txt` in local ML setup)

## Local Backend (Optional)
```bash
pip install -r requirements.txt
uvicorn main:app --reload
