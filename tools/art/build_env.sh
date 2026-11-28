#!/bin/sh
# Пересобрать всю графику окружения в стиле B (исходники -> доводка).
set -e
cd "$(dirname "$0")"
for f in forest city fortress cutscene cutscene2; do python3 $f.py; done
python3 stylize_env.py
